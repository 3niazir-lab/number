import {
  addClientErrorLog,
  reportClientErrorToServer,
} from './error-logger';

export async function parseApiErrorResponse(
  res: Response,
  route: string,
  token?: string,
  fallbackMessage = 'خطا در ارتباط با سرور'
): Promise<string> {
  const rawText = await res.text().catch(() => '');
  let parsedError: string | null = null;
  let parsedDetails: string | null = null;

  if (rawText) {
    try {
      const json = JSON.parse(rawText) as {
        error?: string;
        details?: string;
      };
      if (json && typeof json.error === 'string' && json.error.trim().length > 0) {
        parsedError = json.error.trim();
      }
      if (json && typeof json.details === 'string' && json.details.trim().length > 0) {
        parsedDetails = json.details.trim();
      }
    } catch {
      parsedDetails = rawText.replace(/\s+/g, ' ').slice(0, 600);
    }
  }

  const finalMessage =
    parsedError ??
    `${fallbackMessage} (کد وضعیت: ${res.status})`;

  const shouldLogLocally = res.status >= 500 || !parsedError;
  if (shouldLogLocally) {
    const entry = addClientErrorLog({
      source: 'client',
      level: res.status >= 500 ? 'error' : 'warn',
      route,
      statusCode: res.status,
      message: finalMessage,
      details: parsedDetails ?? rawText.slice(0, 600),
    });

    if (token && !parsedError) {
      reportClientErrorToServer(token, {
        source: 'client',
        level: 'error',
        route,
        statusCode: res.status,
        message: finalMessage,
        details: entry.details,
      });
    }
  } else if (res.status >= 400) {
    addClientErrorLog({
      source: 'client',
      level: 'warn',
      route,
      statusCode: res.status,
      message: finalMessage,
      details: parsedDetails,
    });
  }

  return finalMessage;
}

export async function apiFetch<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const routeLabel = `${(options.method ?? 'GET').toUpperCase()} ${url}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
    });
  } catch (networkErr) {
    const msg = 'خطا در برقراری ارتباط شبکه با سرور';
    addClientErrorLog({
      source: 'client',
      level: 'error',
      route: routeLabel,
      statusCode: 0,
      message: msg,
      details:
        networkErr instanceof Error ? networkErr.message : String(networkErr),
    });
    throw new Error(msg);
  }

  if (!res.ok) {
    const errMsg = await parseApiErrorResponse(res, routeLabel, token);
    throw new Error(errMsg);
  }

  return res.json() as Promise<T>;
}

export async function downloadAuthenticatedFile(
  url: string,
  token: string,
  fallbackFilename: string
): Promise<void> {
  const routeLabel = `GET ${url}`;
  let res: Response;
  try {
    res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch (networkErr) {
    const msg = 'خطا در برقراری ارتباط شبکه هنگام دانلود فایل';
    addClientErrorLog({
      source: 'client',
      level: 'error',
      route: routeLabel,
      statusCode: 0,
      message: msg,
      details:
        networkErr instanceof Error ? networkErr.message : String(networkErr),
    });
    throw new Error(msg);
  }

  if (!res.ok) {
    const errMsg = await parseApiErrorResponse(
      res,
      routeLabel,
      token,
      'دانلود فایل انجام نشد.'
    );
    throw new Error(errMsg);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export function formatPersianDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatPersianNumber(n: number): string {
  return new Intl.NumberFormat('fa-IR').format(n);
}
