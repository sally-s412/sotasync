import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';

export interface FieldError { field: string; code: string; message: string }

/** RFC 9457 problem with the stable business `code` the frontend maps to a message (common.yaml#Problem). */
export class Problem extends Error {
  constructor(public status: number, public code: string, public title: string, public detail?: string, public errors?: FieldError[]) {
    super(detail ?? title);
  }
}

export const problems = {
  unauthorized: () => new Problem(401, 'UNAUTHENTICATED', 'Unauthorized', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'),
  invalidCredentials: () => new Problem(401, 'INVALID_CREDENTIALS', 'Unauthorized', 'Email hoặc mật khẩu không đúng.'),
  forbidden: (detail = 'Bạn không có quyền thực hiện thao tác này.') => new Problem(403, 'FORBIDDEN', 'Forbidden', detail),
  workspaceRequired: () => new Problem(403, 'WORKSPACE_REQUIRED', 'Forbidden', 'Chọn một không gian làm việc trước.'),
  moduleDisabled: (m: string) => new Problem(403, 'MODULE_DISABLED', 'Forbidden', `Phân hệ ${m} chưa được bật cho không gian làm việc này.`),
  notFound: (what = 'Dữ liệu') => new Problem(404, 'NOT_FOUND', 'Not found', `${what} không tồn tại hoặc bạn không có quyền xem.`),
  conflict: (code: string, detail: string) => new Problem(409, code, 'Conflict', detail),
  versionMismatch: () => new Problem(412, 'VERSION_MISMATCH', 'Precondition failed', 'Dữ liệu đã được người khác thay đổi. Tải lại để xem bản mới nhất.'),
  ifMatchRequired: () => new Problem(428, 'IF_MATCH_REQUIRED', 'Precondition required', 'Thiếu phiên bản dữ liệu (If-Match).'),
  validation: (errors: FieldError[]) => new Problem(422, 'VALIDATION_FAILED', 'Validation failed', 'Dữ liệu chưa hợp lệ.', errors),
  unavailable: (code: string, detail: string) => new Problem(503, code, 'Service unavailable', detail),
  badRequest: (code: string, detail: string) => new Problem(400, code, 'Bad request', detail),
  rateLimited: () => new Problem(429, 'RATE_LIMITED', 'Too many requests', 'Bạn đã thử quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.'),
};

/** Every error leaves as application/problem+json; unexpected errors never expose internals. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();
    let p: Problem;
    if (e instanceof Problem) p = e;
    else if (e instanceof HttpException) {
      const s = e.getStatus();
      p = s === 404 ? new Problem(404, 'ROUTE_NOT_FOUND', 'Not found', 'Không có đường dẫn này.')
        : s === 413 ? new Problem(413, 'PAYLOAD_TOO_LARGE', 'Payload too large', 'Dữ liệu gửi lên quá lớn.')
        : s < 500 ? new Problem(s, 'BAD_REQUEST', 'Bad request', 'Yêu cầu không hợp lệ.')
        : new Problem(500, 'INTERNAL', 'Internal error', 'Máy chủ gặp lỗi. Vui lòng thử lại.');
    } else {
      console.error(JSON.stringify({ level: 'error', requestId: req.headers['x-request-id'], path: req.path, error: String((e as Error)?.stack ?? e) }));
      p = new Problem(500, 'INTERNAL', 'Internal error', 'Máy chủ gặp lỗi. Vui lòng thử lại.');
    }
    if (p.status === 429) res.setHeader('Retry-After', '60');
    res.status(p.status).type('application/problem+json').send(JSON.stringify({
      type: 'about:blank', title: p.title, status: p.status, code: p.code, detail: p.detail, instance: req.originalUrl,
      ...(p.errors?.length ? { errors: p.errors } : {}),
    }));
  }
}
