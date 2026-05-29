export function logError(component: string, error: unknown) {
  console.error(`[${component}] Error:`, error);
}

export function logWarning(component: string, warning: unknown) {
  console.warn(`[${component}] Warning:`, warning);
}