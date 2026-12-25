// Generated from openapi/crm-workspace.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/contacts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List contacts
         * @description Without an archived filter, returns active contacts.
         */
        get: operations["listContacts"];
        put?: never;
        /** Create contact */
        post: operations["createContact"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/contacts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get contact */
        get: operations["getContact"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update contact */
        patch: operations["updateContact"];
        trace?: never;
    };
    "/opportunities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List opportunities */
        get: operations["listOpportunitys"];
        put?: never;
        /** Create opportunity */
        post: operations["createOpportunity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/opportunities/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get opportunity */
        get: operations["getOpportunity"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Update opportunity
         * @description Closed opportunities can reopen to negotiation. Amount is an integer in VND.
         */
        patch: operations["updateOpportunity"];
        trace?: never;
    };
    "/activities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List activities */
        get: operations["listActivitys"];
        put?: never;
        /** Create activity */
        post: operations["createActivity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/activities/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get activity */
        get: operations["getActivity"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Update activity
         * @description Complete or cancel a planned activity with a result. Reschedule by changing dueAt.
         */
        patch: operations["updateActivity"];
        trace?: never;
    };
    "/customers/{id}/timeline": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read CRM history newest first */
        get: operations["getCustomerTimeline"];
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
        /** @enum {string} */
        OpportunityStage: "new" | "discovery" | "proposal" | "negotiation" | "won" | "lost";
        /** @enum {string} */
        ActivityStatus: "planned" | "done" | "cancelled";
        Contact: {
            id: string;
            customerId: string;
            /** Format: date-time */
            updatedAt: string;
            version: number;
            fullName: string;
            jobTitle?: string | null;
            email?: string | null;
            phone?: string | null;
            archived: boolean;
        };
        Opportunity: {
            id: string;
            customerId: string;
            /** Format: date-time */
            updatedAt: string;
            version: number;
            title: string;
            amount: number;
            expectedClose?: string | null;
            stage: components["schemas"]["OpportunityStage"];
            owner: components["schemas"]["EmployeeRef"];
            /** @description Win probability in percent. The stage default (new 10, discovery 25, proposal 50, negotiation 75, won 100, lost 0) unless set manually on an open opportunity. */
            probability: number;
            /** @description True when probability was set by hand; moving to another stage resets it. */
            probabilityManual: boolean;
            lostReason?: components["schemas"]["LostReason"] | null;
            lostNote?: string | null;
        };
        /**
         * @description price = giá, competitor = đối thủ, no_budget = không có ngân sách, no_decision = không ra quyết định, timing = thời điểm chưa phù hợp, other = khác.
         * @enum {string}
         */
        LostReason: "price" | "competitor" | "no_budget" | "no_decision" | "timing" | "other";
        Activity: {
            id: string;
            customerId: string;
            /** Format: date-time */
            updatedAt: string;
            version: number;
            subject: string;
            /** @enum {string} */
            kind: "call" | "meeting" | "email" | "task";
            /** Format: date-time */
            dueAt: string;
            opportunityId?: string | null;
            status: components["schemas"]["ActivityStatus"];
            result?: string | null;
            owner: components["schemas"]["EmployeeRef"];
        };
        TimelineEvent: {
            id: string;
            resource: string;
            resourceId: string;
            action: string;
            actor: components["schemas"]["EmployeeRef"];
            fromStatus?: string | null;
            toStatus?: string | null;
            /** Format: date-time */
            at: string;
        };
        ContactInput: {
            customerId: string;
            fullName: string;
            jobTitle?: string | null;
            email?: string | null;
            phone?: string | null;
        };
        ContactPatch: {
            fullName?: string;
            jobTitle?: string | null;
            email?: string | null;
            phone?: string | null;
            archived?: boolean;
        };
        OpportunityInput: {
            customerId: string;
            title: string;
            amount: number;
            expectedClose?: string | null;
        };
        OpportunityPatch: {
            title?: string;
            amount?: number;
            expectedClose?: string | null;
            stage?: components["schemas"]["OpportunityStage"];
            /** @description Manual override; null returns to the stage default. Ignored once the opportunity is won or lost. */
            probability?: number | null;
            /** @description Required with stage lost, and only allowed with it. */
            lostReason?: components["schemas"]["LostReason"];
            lostNote?: string | null;
        };
        ActivityInput: {
            customerId: string;
            subject: string;
            /** @enum {string} */
            kind: "call" | "meeting" | "email" | "task";
            /** Format: date-time */
            dueAt: string;
            opportunityId?: string | null;
        };
        ActivityPatch: {
            subject?: string;
            /** @enum {string} */
            kind?: "call" | "meeting" | "email" | "task";
            /** Format: date-time */
            dueAt?: string;
            opportunityId?: string | null;
            /** @enum {string} */
            status?: "done" | "cancelled";
            result?: string;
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
        /** @description Reference to an employee of the tenant (demo data uses EMP-001…EMP-007). */
        EmployeeRef: {
            /** @example EMP-002 */
            id: string;
            /** @example Bùi Quang Lợi */
            displayName: string;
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
        /** @description Resource does not exist in this tenant. */
        NotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The requested state transition is not allowed from the current state. */
        Conflict: {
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
    };
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listContacts: {
        parameters: {
            query?: {
                customerId?: string;
                q?: string;
                cursor?: string;
                limit?: number;
                archived?: "true" | "false";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Contact"][];
                        page: components["schemas"]["PageInfo"];
                    };
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    createContact: {
        parameters: {
            query?: never;
            header: {
                /** @description UUID for retry-safe creation */
                "Idempotency-Key": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContactInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    /** @description Resource version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Contact"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    getContact: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    /** @description Resource version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Contact"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    updateContact: {
        parameters: {
            query?: never;
            header: {
                /** @description Strong ETag last read from the resource */
                "If-Match": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContactPatch"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    /** @description Resource version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Contact"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    listOpportunitys: {
        parameters: {
            query?: {
                customerId?: string;
                q?: string;
                cursor?: string;
                limit?: number;
                stage?: components["schemas"]["OpportunityStage"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Opportunity"][];
                        page: components["schemas"]["PageInfo"];
                    };
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    createOpportunity: {
        parameters: {
            query?: never;
            header: {
                /** @description UUID for retry-safe creation */
                "Idempotency-Key": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OpportunityInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    /** @description Resource version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Opportunity"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    getOpportunity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    /** @description Resource version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Opportunity"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    updateOpportunity: {
        parameters: {
            query?: never;
            header: {
                /** @description Strong ETag last read from the resource */
                "If-Match": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OpportunityPatch"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    /** @description Resource version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Opportunity"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    listActivitys: {
        parameters: {
            query?: {
                customerId?: string;
                q?: string;
                cursor?: string;
                limit?: number;
                status?: components["schemas"]["ActivityStatus"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Activity"][];
                        page: components["schemas"]["PageInfo"];
                    };
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    createActivity: {
        parameters: {
            query?: never;
            header: {
                /** @description UUID for retry-safe creation */
                "Idempotency-Key": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ActivityInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    /** @description Resource version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Activity"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    getActivity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    /** @description Resource version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Activity"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    updateActivity: {
        parameters: {
            query?: never;
            header: {
                /** @description Strong ETag last read from the resource */
                "If-Match": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ActivityPatch"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    /** @description Resource version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Activity"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    getCustomerTimeline: {
        parameters: {
            query?: {
                cursor?: string;
                limit?: number;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["TimelineEvent"][];
                        page: components["schemas"]["PageInfo"];
                    };
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
}
