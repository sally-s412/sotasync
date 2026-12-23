import { problems, type FieldError } from './problem.js';

type Obj = Record<string, unknown>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Small explicit validator: collects field errors (422) in the contract's `errors[]` shape. */
export class V {
  errors: FieldError[] = [];
  constructor(readonly body: unknown) {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw problems.badRequest('BODY_REQUIRED', 'Thiếu nội dung yêu cầu (JSON object).');
  }
  get obj() { return this.body as Obj; }
  has(k: string) { return Object.prototype.hasOwnProperty.call(this.obj, k); }
  fail(field: string, code: string, message: string) { this.errors.push({ field, code, message }); return undefined; }

  str(k: string, o: { min?: number; max: number; required?: boolean; nullable?: boolean; from?: Obj; path?: string; email?: boolean }): string | null | undefined {
    const src = o.from ?? this.obj; const path = o.path ?? k; const v = src[k];
    if (v === undefined) return o.required ? this.fail(path, 'required', 'Bắt buộc nhập.') : undefined;
    if (v === null) return o.nullable ? null : this.fail(path, 'required', 'Bắt buộc nhập.');
    if (typeof v !== 'string') return this.fail(path, 'type', 'Phải là chuỗi ký tự.');
    const s = v.trim();
    if (s === '' && o.nullable && !o.min) return null;
    if (s.length < (o.min ?? 0)) return this.fail(path, 'too_short', `Tối thiểu ${o.min} ký tự.`);
    if (s.length > o.max) return this.fail(path, 'too_long', `Tối đa ${o.max} ký tự.`);
    if (o.email && !EMAIL.test(s)) return this.fail(path, 'email', 'Email không hợp lệ.');
    return s;
  }
  bool(k: string, required = true): boolean | undefined {
    const v = this.obj[k];
    if (v === undefined) return required ? this.fail(k, 'required', 'Bắt buộc nhập.') : undefined;
    if (typeof v !== 'boolean') return this.fail(k, 'type', 'Phải là true hoặc false.');
    return v;
  }
  oneOf<T extends string>(k: string, values: readonly T[], required = true): T | undefined {
    const v = this.obj[k];
    if (v === undefined) return required ? this.fail(k, 'required', 'Bắt buộc nhập.') : undefined;
    if (typeof v !== 'string' || !values.includes(v as T)) return this.fail(k, 'enum', `Giá trị hợp lệ: ${values.join(', ')}.`);
    return v as T;
  }
  object(k: string, required = true): Obj | null | undefined {
    const v = this.obj[k];
    if (v === undefined) return required ? this.fail(k, 'required', 'Bắt buộc nhập.') : undefined;
    if (v === null) return null;
    if (typeof v !== 'object' || Array.isArray(v)) return this.fail(k, 'type', 'Phải là đối tượng.');
    return v as Obj;
  }
  done() { if (this.errors.length) throw problems.validation(this.errors); }
}

/** `If-Match: "3"` (also accepts W/"3" and a bare number) → 3. */
export function ifMatch(h: string | undefined): number {
  if (!h) throw problems.ifMatchRequired();
  const m = /^(?:W\/)?"?(\d{1,9})"?$/.exec(h.trim());
  if (!m) throw problems.versionMismatch();
  return Number(m[1]);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function idempotencyKey(h: string | undefined, required: boolean): string | undefined {
  if (!h) { if (required) throw problems.badRequest('IDEMPOTENCY_KEY_REQUIRED', 'Thiếu Idempotency-Key.'); return undefined; }
  if (!UUID.test(h)) throw problems.badRequest('IDEMPOTENCY_KEY_INVALID', 'Idempotency-Key phải là UUID.');
  return h.toLowerCase();
}
