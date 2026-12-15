import passport from 'passport';
import { Strategy as LocalStrategy } from 'passport-local';
import { dbStorage } from './storage-db';
import type { User } from '../shared/schema';
import { logger } from './lib/logger';

// Configure Passport Local Strategy
passport.use(
  new LocalStrategy(
    {
      usernameField: 'username',
      passwordField: 'password',
    },
    async (username, password, done) => {
      try {
        const user = await dbStorage.verifyPassword(username, password);

        if (!user) {
          return done(null, false, { message: 'Invalid username or password' });
        }

        return done(null, user);
      } catch (error) {
        return done(error);
      }
    }
  )
);

// Serialize user for session
passport.serializeUser((user: any, done) => {
  logger.auth('User serialization initiated', { userId: user.id });
  done(null, user.id);
});

// Deserialize user from session
passport.deserializeUser(async (id: string, done) => {
  try {
    logger.auth('User deserialization initiated', { userId: id });
    const user = await dbStorage.getUser(id);
    logger.auth('User deserialization completed', {
      userId: id,
      found: !!user,
    });
    done(null, user);
  } catch (error) {
    logger.error('User deserialization error', { error, userId: id });
    done(error);
  }
});

export { passport };
