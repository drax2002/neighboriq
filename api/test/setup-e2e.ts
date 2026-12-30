process.env.PORT = process.env.PORT ?? '3000';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1d';
process.env.ORIGIN_SECRET = process.env.ORIGIN_SECRET ?? 'test-origin-secret';
process.env.DB_SSL = process.env.DB_SSL ?? 'false';
