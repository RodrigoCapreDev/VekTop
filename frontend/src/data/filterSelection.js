export function toggleValue(values, key) {
  return values.includes(key) ? values.filter(value => value !== key) : [...values, key]
}
