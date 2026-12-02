export interface Env {
	DB: D1Database;
	PHOTOS?: R2Bucket;
	AUTH_PEPPER: string;
	SETUP_TOKEN?: string;
}

export type Role = "sysadmin" | "school_admin" | "teacher" | "student";

export interface SessionUser {
	id: string;
	role: Role;
	school_id: string | null;
	email: string | null;
	name: string;
	must_change_password: number;
	location_allowed: number;
}

export interface AppEnv {
	Bindings: Env;
	Variables: { user: SessionUser };
}
