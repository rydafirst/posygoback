const BASE_URL = "https://api.flutterwave.com/v3";
const TIMEOUT_MS = 20_000;

interface Envelope<T> {
  status: string;
  message?: string;
  data?: T;
}

export class FlutterwaveRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "FlutterwaveRequestError";
  }

  get definite(): boolean {
    return this.status >= 400 && this.status < 500;
  }
}

export class FlutterwaveClient {
  constructor(private readonly secretKey: string) {}

  get(path: string): Promise<unknown> {
    return this.request("GET", path);
  }

  post(path: string, body: Record<string, unknown>, idempotencyKey?: string): Promise<unknown> {
    return this.request("POST", path, body, idempotencyKey);
  }

  private async request(method: "GET" | "POST", path: string, body?: Record<string, unknown>, idempotencyKey?: string): Promise<unknown> {
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: { authorization: `Bearer ${this.secretKey}`, "content-type": "application/json", ...(idempotencyKey ? { "x-idempotency-key": idempotencyKey } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const envelope = (await response.json().catch(() => ({ status: "error" }))) as Envelope<unknown>;
    if (!response.ok || envelope.status !== "success") {
      throw new FlutterwaveRequestError(envelope.message ?? `Flutterwave answered ${response.status}`, response.status);
    }
    return envelope.data;
  }
}

export function isLiveKey(secretKey: string): boolean {
  return !secretKey.startsWith("FLWSECK_TEST");
}
