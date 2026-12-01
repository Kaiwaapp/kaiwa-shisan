export function appleWebKit(userAgent: string) {
  return /AppleWebKit/i.test(userAgent) &&
    (/iPhone|iPad|iPod/i.test(userAgent) || /Safari/i.test(userAgent) && !/Chrome|Chromium|Edg/i.test(userAgent));
}
