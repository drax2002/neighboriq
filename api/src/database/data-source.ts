import { DataSource } from 'typeorm';
import 'dotenv/config';

const getRequiredEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const getRequiredNumberEnv = (name: string): number => {
  const value = Number(getRequiredEnv(name));
  if (Number.isNaN(value)) {
    throw new Error(`Environment variable ${name} must be a number`);
  }
  return value;
};

const getSslConfig = () =>
  process.env.DB_SSL === 'true'
    ? {
        rejectUnauthorized: false,
      }
    : false;

export default new DataSource({
  type: 'postgres',

  host: getRequiredEnv('DB_HOST'),
  port: getRequiredNumberEnv('DB_PORT'),
  username: getRequiredEnv('DB_USERNAME'),
  password: getRequiredEnv('DB_PASSWORD'),
  database: getRequiredEnv('DB_NAME'),
  entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  migrations:
    process.env.NODE_ENV === 'production'
      ? ['dist/database/migrations/*.js']
      : ['src/database/migrations/*.ts'],
  synchronize: false,
  ssl: getSslConfig(),
});
