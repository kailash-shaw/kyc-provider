export interface JwtClaims {
  sub: string;
  tenant_id: string;
  investor_id: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedRequest extends Request {
  user: JwtClaims;
}
