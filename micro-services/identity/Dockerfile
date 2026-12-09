FROM node:22-bookworm

WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --include=dev && ./node_modules/.bin/prisma generate

COPY tsconfig.json ./
COPY src ./src

ENV PORT=3000

EXPOSE 3000

CMD ["node", "--import", "tsx", "src/server.ts"]
