/**
 * Shared validation rule factories for the four forms.
 * Each returns a FieldRule<T> compatible with useFormValidation.
 */

/** Positive integer or empty */
export function positiveIntegerOrEmpty(label: string) {
  return (value: string) => {
    if (!value.trim()) return undefined          // optional field
    const n = Number(value)
    if (!Number.isInteger(n) || n <= 0)
      return `${label} must be a positive whole number.`
    return undefined
  }
}

/** Required positive integer */
export function requiredPositiveInteger(label: string) {
  return (value: string) => {
    if (!value.trim()) return `${label} is required.`
    const n = Number(value)
    if (!Number.isInteger(n) || n <= 0)
      return `${label} must be a positive whole number.`
    return undefined
  }
}

/** Required non-empty string */
export function requiredString(label: string, max = 255) {
  return (value: string) => {
    if (!value.trim()) return `${label} is required.`
    if (value.trim().length > max)
      return `${label} must be ${max} characters or fewer (currently ${value.trim().length}).`
    return undefined
  }
}

/** Optional string with max length */
export function optionalString(label: string, max = 1000) {
  return (value: string) => {
    if (value.trim().length > max)
      return `${label} must be ${max} characters or fewer.`
    return undefined
  }
}

/** Investigator name: letters, spaces, hyphens, dots only */
export function investigatorName() {
  return (value: string) => {
    if (!value.trim()) return 'Investigator name is required.'
    if (value.trim().length > 100) return 'Name must be 100 characters or fewer.'
    if (!/^[A-Za-z\s.\-']+$/.test(value.trim()))
      return 'Name may only contain letters, spaces, hyphens, apostrophes and dots.'
    return undefined
  }
}

/** Integer in range [min, max] or empty */
export function integerInRangeOrEmpty(label: string, min: number, max: number) {
  return (value: string) => {
    if (!value.trim()) return undefined
    const n = Number(value)
    if (!Number.isInteger(n) || n < min || n > max)
      return `${label} must be a whole number between ${min} and ${max}.`
    return undefined
  }
}

/** Required integer in range */
export function requiredIntegerInRange(label: string, min: number, max: number) {
  return (value: string) => {
    if (!value.trim()) return `${label} is required.`
    const n = Number(value)
    if (!Number.isInteger(n) || n < min || n > max)
      return `${label} must be a whole number between ${min} and ${max}.`
    return undefined
  }
}

/** Non-negative number or empty */
export function nonNegativeNumberOrEmpty(label: string) {
  return (value: string) => {
    if (!value.trim()) return undefined
    const n = Number(value)
    if (isNaN(n) || n < 0) return `${label} must be 0 or greater.`
    return undefined
  }
}

/** Date range: 'to' must be >= 'from' */
export function dateNotBefore(fromValue: () => string, label: string) {
  return (value: string) => {
    if (!value.trim()) return undefined
    const from = fromValue()
    if (!from.trim()) return undefined
    if (new Date(value) < new Date(from))
      return `${label} cannot be before the start date.`
    return undefined
  }
}

/** Required dropdown (not empty string) */
export function requiredSelect(label: string) {
  return (value: string) => {
    if (!value.trim()) return `Please select a ${label}.`
    return undefined
  }
}

/** At-least-one-of: returns error if all listed keys are empty */
export function atLeastOne<T extends Record<string, string>>(
  keys: (keyof T)[],
  message: string,
) {
  return (_value: string, all: T) => {
    const anyFilled = keys.some(k => all[k]?.trim())
    return anyFilled ? undefined : message
  }
}

/** Username or email: required; if '@' is present, validates email format; otherwise validates username */
export function usernameOrEmail() {
  return (value: string) => {
    const trimmed = value.trim()
    if (!trimmed) return 'Username or email is required.'
    if (trimmed.includes('@')) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!emailRegex.test(trimmed))
        return 'Please enter a valid email address (e.g. analyst@bank.com).'
      return undefined
    }
    if (trimmed.length < 3)
      return 'Username must be at least 3 characters.'
    if (!/^[A-Za-z0-9._-]+$/.test(trimmed))
      return 'Username may only contain letters, numbers, dots, underscores and hyphens.'
    return undefined
  }
}

/** Password: required, minimum length */
export function requiredPassword(minLength = 6) {
  return (value: string) => {
    if (!value) return 'Password is required.'
    if (value.length < minLength)
      return `Password must be at least ${minLength} characters.`
    return undefined
  }
}
