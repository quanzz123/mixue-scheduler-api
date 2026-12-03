import appConfig from './app.config';
import jwtConfig from './jwt.config';

export { appConfig, jwtConfig };
export { validate } from './env.validation';

export const configurations = [appConfig, jwtConfig];
