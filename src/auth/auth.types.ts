export type UserRole = 'delegator' | 'collaborator';
export type UserStatus = 'active' | 'suspended';

export interface PublicUser {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  profession: string;
  emailVerified: boolean;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
}

export interface StoredUser extends PublicUser {
  passwordHash: string;
}

export interface AuthenticatedRequest extends Request {
  user: PublicUser;
}
import type { Request } from 'express';

