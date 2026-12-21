/**
 * useFormValidation — generic client-side validation hook
 *
 * Usage:
 *   const { values, errors, touched, handleChange, handleBlur,
 *           handleReset, validate, isValid } = useFormValidation(initialValues, rules)
 *
 * Rules are functions: (value, allValues) => string | undefined
 * An undefined return means the field is valid.
 */
import { useState, useCallback } from 'react'

export type FieldRule<T> = (
  value: string,
  all: T,
) => string | undefined

export type ValidationRules<T> = Partial<Record<keyof T, FieldRule<T>>>

export type FormErrors<T> = Partial<Record<keyof T, string>>

export function useFormValidation<T extends Record<string, string>>(
  initialValues: T,
  rules: ValidationRules<T>,
) {
  const [values,  setValues]  = useState<T>(initialValues)
  const [errors,  setErrors]  = useState<FormErrors<T>>({})
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({})
  const [submitted, setSubmitted] = useState(false)

  /** Validate one field; return error string or undefined */
  const validateField = useCallback(
    (name: keyof T, currentValues: T): string | undefined => {
      const rule = rules[name]
      return rule ? rule(currentValues[name] ?? '', currentValues) : undefined
    },
    [rules],
  )

  /** Validate every field; return true if all pass */
  const validate = useCallback((): boolean => {
    const nextErrors: FormErrors<T> = {}
    let valid = true

    for (const name of Object.keys(rules) as (keyof T)[]) {
      const err = validateField(name, values)
      if (err) {
        nextErrors[name] = err
        valid = false
      }
    }

    setErrors(nextErrors)
    setSubmitted(true)
    // Mark all as touched so errors show
    const allTouched = Object.fromEntries(
      Object.keys(initialValues).map(k => [k, true]),
    ) as Partial<Record<keyof T, boolean>>
    setTouched(allTouched)
    return valid
  }, [values, rules, validateField, initialValues])

  const handleChange = useCallback(
    (name: keyof T, value: string) => {
      const next = { ...values, [name]: value } as T
      setValues(next)
      // Re-validate the changed field if already touched or submitted
      if (touched[name] || submitted) {
        const err = rules[name]?.(value, next)
        setErrors(prev => ({ ...prev, [name]: err }))
      }
    },
    [values, touched, submitted, rules],
  )

  const handleBlur = useCallback(
    (name: keyof T) => {
      setTouched(prev => ({ ...prev, [name]: true }))
      const err = validateField(name, values)
      setErrors(prev => ({ ...prev, [name]: err }))
    },
    [values, validateField],
  )

  const handleReset = useCallback(() => {
    setValues(initialValues)
    setErrors({})
    setTouched({})
    setSubmitted(false)
  }, [initialValues])

  const isValid = Object.values(errors).every(e => !e)

  return {
    values,
    errors,
    touched,
    submitted,
    handleChange,
    handleBlur,
    handleReset,
    validate,
    isValid,
    setValues,
  }
}
