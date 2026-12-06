import { getCountries, getCountryCallingCode, parsePhoneNumberFromString } from 'libphonenumber-js'

const displayNames = new Intl.DisplayNames(['en'], { type: 'region' })

export const COUNTRIES = getCountries()
  .map(iso => ({ iso, name: displayNames.of(iso) || iso, callingCode: getCountryCallingCode(iso) }))
  .sort((a, b) => a.name.localeCompare(b.name))

export function getSelectedCountry(iso) {
  return COUNTRIES.find(country => country.iso === iso) || null
}

export function normalizePhoneForCountry(value, iso) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  const parsed = raw.startsWith('+')
    ? parsePhoneNumberFromString(raw)
    : iso && iso !== 'OTHER'
      ? parsePhoneNumberFromString(raw, iso)
      : null

  if (!parsed || !parsed.isValid()) {
    throw new Error(iso === 'OTHER'
      ? 'For Other, enter a valid phone number beginning with + and its country code.'
      : 'Enter a valid phone number for the country you selected.')
  }

  if (iso && iso !== 'OTHER') {
    const selected = getSelectedCountry(iso)
    if (selected && parsed.countryCallingCode !== selected.callingCode) {
      throw new Error('The phone number country code does not match the country you selected.')
    }
  }

  return parsed.number
}
