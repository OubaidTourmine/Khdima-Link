FROM node:22-bookworm

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci

COPY tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src

RUN DATABASE_URL=postgresql://localhost/company_jobs npm run build

ENV PORT=3000
EXPOSE 3000

CMD ["node", "dist/server.js"]
