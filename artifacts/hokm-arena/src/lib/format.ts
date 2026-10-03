export function initials(value = 'ه') { return value.split(' ').map((part) => part[0]).slice(0, 2).join(''); }
export function errorText(error: unknown) { return error instanceof Error ? error.message : 'خطایی پیش آمد. دوباره تلاش کنید.'; }
export function formatNumber(value: number | undefined) { return new Intl.NumberFormat('fa-IR').format(value ?? 0); }
