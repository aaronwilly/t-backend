export class Auth {}

export class SignInData {
  email: string;
  username: string;
  role: string;
  id: string;
  preferred_language?: string;
}
export class AuthResult extends SignInData {
  accessToken: string;
}

export class TokenPayloadData {
  sub: string; // email
  username: string;
  role: string;
  id: string;
}
