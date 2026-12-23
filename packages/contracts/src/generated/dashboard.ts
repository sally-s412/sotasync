// Generated from openapi/dashboard.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/dashboard": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getDashboard"];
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
    schemas: never;
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getDashboard: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Dashboard sections. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        generatedAt: string;
                        timeZone: string;
                        /** Format: date */
                        today: string;
                        /** @constant */
                        currency: "VND";
                        leads: Record<string, never> | null;
                        sales: Record<string, never> | null;
                        activities: Record<string, never> | null;
                        quotations: Record<string, never> | null;
                        receivables: Record<string, never> | null;
                        care: Record<string, never> | null;
                    };
                };
            };
        };
    };
}
