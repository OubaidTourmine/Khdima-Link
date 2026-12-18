FROM node:22-bookworm

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY tsconfig.json ./
COPY prisma ./prisma
COPY src ./src
RUN DATABASE_URL=postgresql://localhost/notification npm run build \
    && cp src/generated/prisma/*.node dist/generated/prisma/ \
    && test -f dist/server.js

ENV NODE_ENV=production PORT=3000 NOTIFICATION_AUTH_MODE=bearer
EXPOSE 3000

USER node
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/server.js"]
