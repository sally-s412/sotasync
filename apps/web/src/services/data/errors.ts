/** One error type for every adapter so screens handle failures the same way in Demo and Production. */
export type ApiErrorKind = 'unauthorized' | 'forbidden' | 'not_found' | 'validation' | 'conflict' | 'precondition' | 'rate_limited' | 'network' | 'timeout' | 'server';

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    readonly status = 0,
    readonly code?: string,
    readonly fields: Record<string, string> = {},
    /** True when the request may have reached the server (network drop/timeout on a write): retry with the same Idempotency-Key. */
    readonly outcomeUnknown = false,
  ) { super(message); this.name = 'ApiError'; }
}

const KIND_BY_STATUS: Record<number, ApiErrorKind> = { 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 412: 'precondition', 422: 'validation', 429: 'rate_limited' };
const MESSAGE_BY_KIND: Record<ApiErrorKind, string> = {
  unauthorized: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  forbidden: 'Bạn không có quyền thực hiện thao tác này.',
  not_found: 'Không tìm thấy dữ liệu, hoặc bạn không có quyền xem.',
  validation: 'Vui lòng kiểm tra lại thông tin đã nhập.',
  conflict: 'Dữ liệu bị trùng hoặc không còn hợp lệ cho thao tác này.',
  precondition: 'Bản ghi vừa được người khác cập nhật. Hãy tải lại để xem phiên bản mới nhất.',
  rate_limited: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
  network: 'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.',
  timeout: 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.',
  server: 'Máy chủ gặp sự cố. Vui lòng thử lại sau.',
};

export function kindOf(status: number): ApiErrorKind { return KIND_BY_STATUS[status] ?? 'server'; }
export function defaultMessage(kind: ApiErrorKind) { return MESSAGE_BY_KIND[kind]; }
export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : MESSAGE_BY_KIND.server);
