// Generated from openapi/sales-orders.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/quotations/{quotationId}:create-order": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Create the draft order from an accepted quotation and its linked contract
         * @description One order per source quotation in the tenant. The API snapshots the approved
         *     quotation's customer, lines, totals, currency and payment terms. Order creation,
         *     linking it to the quotation, advancing the quotation version and audit are atomic.
         *     Replay of the same request with the same Idempotency-Key returns the original
         *     result even after the quotation version changes. Look up replays after authorization
         *     and before evaluating the current quotation version. The key is scoped to the
         *     caller and tenant. Reusing it with a different quotation or body returns 409.
         *     Refresh the quotation after creation to pick up its new ETag and salesOrderId.
         */
        post: operations["createSalesOrderFromQuotation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/sales-orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List sales orders */
        get: operations["listSalesOrders"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/sales-orders/{salesOrderId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get a sales order */
        get: operations["getSalesOrder"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        CreateSalesOrderInput: {
            /** @description ID of the existing contract linked to the source quotation. */
            contractId: string;
        };
        SalesOrderSummary: {
            id: string;
            /** @description Human-readable number assigned by the API. */
            number: string;
            quotationId: string;
            contractId: string;
            customer: {
                id: string;
                name: string;
            };
            /** @constant */
            status: "draft";
            grandTotal: components["schemas"]["Money"];
        };
        SalesOrder: components["schemas"]["SalesOrderSummary"] & {
            paymentTerms?: string | null;
            currency: string;
            lines: components["schemas"]["QuotationLine"][];
            totals: components["schemas"]["QuotationTotals"];
            audit: components["schemas"]["AuditStamp"];
            readonly version: number;
        };
        Money: {
            /** @description Amount in the currency's minor unit. VND has none, so this is whole đồng. */
            amount: number;
            /** @example VND */
            currency: string;
        };
        QuotationLineInput: {
            /** @description Optional link to the product catalog (feature catalog-*); free-text lines allowed. */
            productId?: string | null;
            description: string;
            /**
             * @example gói
             * @example tháng
             * @example người dùng
             */
            unit?: string | null;
            quantity: number;
            unitPrice: components["schemas"]["Money"];
            /**
             * @description Same 0–100 rule the prototype validates today. Maximum allowed discount is **PO decision D-W2-4**.
             * @default 0
             */
            discountPercent: number;
        };
        QuotationLine: components["schemas"]["QuotationLineInput"] & {
            lineNo: number;
            readonly lineTotal: components["schemas"]["Money"];
        };
        /**
         * @description Server-calculated. Proposed formula: lineTotal = quantity × unitPrice × (1 − discount%);
         *     subtotal = Σ lineTotal; grandTotal = subtotal + taxTotal.
         *     **PO/Tech decision D-W2-5:** VAT rate(s), whether tax is per line or per document,
         *     and rounding (proposal: round half up to whole đồng per line).
         */
        QuotationTotals: {
            subtotal: components["schemas"]["Money"];
            discountTotal: components["schemas"]["Money"];
            taxTotal: components["schemas"]["Money"];
            grandTotal: components["schemas"]["Money"];
        };
        /** @description Reference to an employee of the tenant (demo data uses EMP-001…EMP-007). */
        EmployeeRef: {
            /** @example EMP-002 */
            id: string;
            /** @example Bùi Quang Lợi */
            displayName: string;
        };
        AuditStamp: {
            /** Format: date-time */
            createdAt: string;
            createdBy: components["schemas"]["EmployeeRef"];
            /** Format: date-time */
            updatedAt: string;
            updatedBy: components["schemas"]["EmployeeRef"];
        };
        /** @description RFC 9457 problem details with KimKim business fields. */
        Problem: {
            /** Format: uri-reference */
            type: string;
            title: string;
            status: number;
            detail?: string;
            instance?: string;
            /**
             * @description Stable business error code the frontend maps to a message.
             * @example VALIDATION_FAILED
             * @example QUOTATION_INVALID_TRANSITION
             */
            code: string;
            /** @description Field-level validation errors (422 only). */
            errors?: {
                /** @description JSON pointer-like path, e.g. `lines[0].quantity`. */
                field: string;
                code: string;
                message: string;
            }[];
        };
        PageInfo: {
            nextCursor?: string | null;
            hasMore: boolean;
        };
    };
    responses: {
        /** @description Malformed request. */
        BadRequest: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Missing or expired access token. */
        Unauthorized: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The user lacks the permission for this operation. */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `If-Match` does not match the current version (someone else changed it). */
        PreconditionFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Business validation failed; see `errors`. */
        ValidationFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Resource does not exist in this tenant. */
        NotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        /** @description ETag from the last read of the resource. A mismatch returns 412. */
        IfMatch: string;
        /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
        IdempotencyKey: string;
        /** @description Opaque cursor from `page.nextCursor` of the previous response. */
        Cursor: string;
        Limit: number;
    };
    requestBodies: never;
    headers: {
        /** @description Version tag of the returned resource; send it back as `If-Match`. */
        ETag: string;
    };
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    createSalesOrderFromQuotation: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
                /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "contractId": "con_01HZX7M2"
                 *     }
                 */
                "application/json": components["schemas"]["CreateSalesOrderInput"];
            };
        };
        responses: {
            /** @description Draft order created. */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    /**
                     * @description URL of the created order.
                     * @example /api/v1/sales-orders/ord_01HZX7M2
                     */
                    Location?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SalesOrder"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description The quotation or contract is not visible to the caller (`NOT_FOUND`). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Quotation is not eligible (QUOTATION_INVALID_TRANSITION), contract is not linked (CONTRACT_NOT_LINKED), an order already exists (SALES_ORDER_ALREADY_EXISTS), or the key was reused for a different request (IDEMPOTENCY_KEY_REUSED). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    listSalesOrders: {
        parameters: {
            query?: {
                /** @description Opaque cursor from `page.nextCursor` of the previous response. */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
                customerId?: string;
                quotationId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of orders, newest first with ID as the tie-breaker. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["SalesOrderSummary"][];
                        page: components["schemas"]["PageInfo"];
                    };
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    getSalesOrder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                salesOrderId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Draft order and its source references. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SalesOrder"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
}
