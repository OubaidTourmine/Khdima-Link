FROM node:22-bookworm

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci

COPY tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src

RUN DATABASE_URL=postgresql://localhost/build npm run build && cp src/generated/prisma/*.node dist/generated/prisma/

EXPOSE 3000

CMD ["node", "dist/server.js"]
