import { isResponseStaff } from '../response/access'
import { useAuth } from '../context/AuthContext'
import { apiClient } from '../api/client'
import type { Transport } from '../response/model'
import Workspace from '../response/Workspace'

const base = '/v1/containment/'
const api: Transport = {
  async get(path, params) { return (await apiClient.get(base + path, {params})).data },
  async post(path, data) { return (await apiClient.post(base + path, data)).data },
}

export default function FraudResponse() {
  const {user} = useAuth()
  if (!user || !isResponseStaff(user.role)) return <p role="alert">Staff access required.</p>
  return <Workspace key={user.user_id + user.role} api={api} actor={{...user, role:user.role}} />
}
