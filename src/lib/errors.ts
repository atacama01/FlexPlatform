export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message
  }
  return 'Something went wrong. Please try again.'
}

export function databaseErrorMessage(message: string | undefined): string {
  if (!message) return 'The change could not be saved.'
  if (message.includes('duplicate key value')) {
    return 'That value is already in use. Choose another one.'
  }
  if (
    message.includes('row-level security') ||
    message.includes('violates row-level security')
  ) {
    return 'You do not have permission to perform this action.'
  }
  if (message.includes('Failed to fetch') || message.includes('fetch failed')) {
    return 'The server could not be reached. Check your connection and try again.'
  }
  return message
}
