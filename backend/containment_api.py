"""Opt-in fraud response HTTP contracts."""
import os
from datetime import timezone
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.routing import APIRoute
from mysql.connector import Error
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from backend.auth_service import get_current_user, require_csrf
from backend import containment_service as service


def enabled():
    if os.getenv("SENTINEL_RESPONSE") != "1":
        raise HTTPException(404, "Fraud response is disabled.")


def reader(user=Depends(get_current_user)):
    service.check(user["role"] in ("Analyst", "Investigator"), "Role not permitted.", 403)
    return user


class ResponseRoute(APIRoute):
    """Handle database failures even in the shared session dependency."""

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def protected(request):
            try:
                return await handler(request)
            except Error:
                raise HTTPException(503, "Response database unavailable.") from None

        return protected


router = APIRouter(prefix="/api/v1/containment", tags=["Simulated fraud response"],
                   dependencies=[Depends(enabled)], route_class=ResponseRoute)
Id = Annotated[int, Field(gt=0, le=2**53 - 1)]
Action = Literal["HOLD", "RESTRICT", "RELEASE", "RECOVER"]
Reason = Annotated[str, Field(min_length=1, max_length=500)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)
    reason: Reason


class Proposal(Input):
    investigation_id: Annotated[int, Field(strict=True, gt=0, le=2**32-1)]
    account_number: Id = Field(strict=True)
    action: Action
    amount: Decimal | None = Field(None, gt=0, max_digits=15, decimal_places=2)
    target_id: Annotated[Id, Field(strict=True)] | None = None
    idem: UUID

    @model_validator(mode="after")
    def shape(self):
        if ((self.action in ("HOLD", "RECOVER")) != (self.amount is not None)
                or (self.action in ("RELEASE", "RECOVER")) != (self.target_id is not None)):
            raise ValueError("Check amount and target for the selected action.")
        return self


class Decision(Input):
    version: Id = Field(strict=True)


class Result(BaseModel):
    request_id: int


class Page(BaseModel):
    items: list[dict]
    total: int


class Summary(BaseModel):
    pending: int
    approved: int
    rejected: int
    restrictions: int
    holds: int
    outstanding: Decimal
    recovered: Decimal


def utc(value):
    return value.astimezone(timezone.utc).replace(tzinfo=None) if value else None


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    limit: int = Field(25, ge=1, le=100)
    offset: int = Field(0, ge=0, le=2**31-1)
    investigation_id: Id | None = None
    account_number: Id | None = None
    request_id: Id | None = None
    actor_id: Id | None = None
    status: str | None = Field(None, max_length=20)
    action: Action | None = None
    event: str | None = Field(None, max_length=32)
    since: AwareDatetime | None = None
    until: AwareDatetime | None = None

    def read(self, collection, case=None):
        values = self.model_dump(exclude={"limit", "offset"})
        if case:
            values["investigation_id"] = case
        values.update(since=utc(self.since), until=utc(self.until))
        if self.since and self.until and self.until < self.since:
            raise HTTPException(422, "Invalid date range.")
        return service.page(collection, values, self.limit, self.offset)


@router.get("/summary")
def summary(user=Depends(reader)) -> Summary:
    return service.summary()


@router.post("/requests")
def submit(body: Proposal, session=Depends(require_csrf)) -> Result:
    return Result(request_id=service.submit(session["user"], body.model_dump()))


@router.get("/requests/{rid}")
def detail(rid: Id, user=Depends(reader)):
    rows = service.page("requests", {"request_id": rid}, 1, 0)["items"]
    service.check(rows, "Request not found.", 404)
    return rows[0]


@router.post("/requests/{rid}/{operation}")
def decide(rid: Id, operation: Literal["approve", "reject", "cancel"], body: Decision,
           session=Depends(require_csrf)) -> Result:
    return Result(request_id=service.decide(session["user"], rid, operation, body.version, body.reason))


@router.get("/cases/{case}/timeline")
def timeline(case: Id, filters: Annotated[Filters, Query()], user=Depends(reader)) -> Page:
    return filters.read("audit", case)


@router.get("/cases/{case}/state")
def state(case: Id, as_of: AwareDatetime, user=Depends(reader)):
    return service.history(case, utc(as_of))


@router.get("/{collection}")
def listing(collection: Literal["requests", "holds", "restrictions", "recoveries", "audit"],
            filters: Annotated[Filters, Query()], user=Depends(reader)) -> Page:
    return filters.read(collection)
