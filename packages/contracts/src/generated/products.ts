// Generated from openapi/products.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listProducts"];
        put?: never;
        post: operations["createProduct"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/products/{productId}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
            };
            cookie?: never;
        };
        get: operations["getProduct"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["updateProduct"];
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** @enum {string} */
        ProductType: "service" | "license" | "hardware" | "other";
        ProductInput: {
            sku: string;
            name: string;
            type: components["schemas"]["ProductType"];
            unit: string;
            unitPrice: components["schemas"]["Money"];
            description?: string | null;
        };
        ProductPatch: {
            sku?: string;
            name?: string;
            type?: components["schemas"]["ProductType"];
            unit?: string;
            unitPrice?: components["schemas"]["Money"];
            description?: string | null;
            active?: boolean;
        };
        Product: {
            id: string;
            sku: string;
            name: string;
            type: components["schemas"]["ProductType"];
            unit: string;
            unitPrice: components["schemas"]["Money"];
            description: string | null;
            active: boolean;
            audit: components["schemas"]["AuditStamp"];
            version: number;
        };
        Money: {
            /** @description Amount in the currency's minor unit. VND has none, so this is whole đồng. */
            amount: number;
            /** @example VND */
            currency: string;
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
        PageInfo: {
            nextCursor?: string | null;
            hasMore: boolean;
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
    };
    responses: {
        /** @description The user lacks the permission for this operation. */
        Forbidden: {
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
        /** @description `If-Match` does not match the current version (someone else changed it). */
        PreconditionFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        /** @description Opaque cursor from `page.nextCursor` of the previous response. */
        Cursor: string;
        Limit: number;
        /** @description Free-text search over the resource's display fields. */
        Search: string;
        /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
        IdempotencyKey: string;
        /** @description ETag from the last read of the resource. A mismatch returns 412. */
        IfMatch: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listProducts: {
        parameters: {
            query?: {
                /** @description Opaque cursor from `page.nextCursor` of the previous response. */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
                /** @description Free-text search over the resource's display fields. */
                q?: components["parameters"]["Search"];
                active?: "true" | "false";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of products. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Product"][];
                        page: components["schemas"]["PageInfo"];
                    };
                };
            };
            403: components["responses"]["Forbidden"];
        };
    };
    createProduct: {
        parameters: {
            query?: never;
            header: {
                /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProductInput"];
            };
        };
        responses: {
            /** @description Created. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Product"];
                };
            };
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    getProduct: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The product. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Product"];
                };
            };
            404: components["responses"]["NotFound"];
        };
    };
    updateProduct: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                productId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProductPatch"];
            };
        };
        responses: {
            /** @description Updated. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Product"];
                };
            };
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
}
