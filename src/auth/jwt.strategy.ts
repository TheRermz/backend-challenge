import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, ExtractJwt } from 'passport-jwt';
import { passportJwtSecret } from 'jwks-rsa';
import { AuthenticatedUser } from './authenticated-user.interface';

export interface JwtPayload {
  sub: string;
  preferred_username: string;
  resource_access?: {
    [key: string]: {
      roles: string[];
    };
  };
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    const keycloakUrl = process.env.KEYCLOAK_URL || 'http://localhost:8080';
    const realm = process.env.KEYCLOAK_REALM || 'wagering';

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 5,
        jwksUri: `${keycloakUrl}/realms/${realm}/protocol/openid-connect/certs`,
      }),
      issuer: `${keycloakUrl}/realms/${realm}`,
      algorithms: ['RS256'],
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    console.log('JwtStrategy.validate called with payload:', payload);
    if (!payload.sub) {
      throw new UnauthorizedException('Invalid token: missing subject');
    }

    // O providerId vem do username do Keycloak
    // Ex: provider-1, provider-2, etc.
    const user = {
      providerId: payload.preferred_username,
      username: payload.preferred_username,
    };
    console.log('JwtStrategy.validate returning user:', user);
    return user;
  }
}
