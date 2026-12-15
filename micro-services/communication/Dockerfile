FROM node:22-bookworm

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src
RUN DATABASE_URL=postgresql://localhost/communication npm run build \
    && cp src/generated/prisma/*.node dist/generated/prisma/

ENV PORT=3000 HOST=0.0.0.0
EXPOSE 3000

CMD ["node", "dist/server.js"]
