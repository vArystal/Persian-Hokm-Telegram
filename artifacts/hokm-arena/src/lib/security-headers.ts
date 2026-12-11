export function telegramSecurityHeaders(): Record<string, string> {
  const initData = (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData;
  return initData ? { 'x-telegram-init-data': initData } : {};
}
