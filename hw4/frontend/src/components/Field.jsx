/** Label + input + the 422 error for this field (from ApiError.fieldErrors). */
export default function Field({ label, name, error, hint, children, ...inputProps }) {
  const fieldError = error?.fieldErrors?.[name]
  return (
    <label className={`field ${fieldError ? 'field-invalid' : ''}`}>
      <span className="field-label">{label}</span>
      {children ?? <input name={name} {...inputProps} />}
      {fieldError ? (
        <span className="field-error">{fieldError}</span>
      ) : (
        hint && <span className="field-hint">{hint}</span>
      )}
    </label>
  )
}
