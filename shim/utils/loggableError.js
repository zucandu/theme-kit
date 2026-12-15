// What a theme may hand to console.error for a caught request error: never the request itself.
export const loggableError = error => error?.response
    ? { status: error.response.status, data: error.response.data }
    : error?.isAxiosError ? { message: error.message, code: error.code } : error;
