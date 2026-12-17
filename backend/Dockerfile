FROM node:20-alpine AS base
WORKDIR /app

RUN apk add --no-cache openssl

COPY package*.json ./
COPY prisma ./prisma/

RUN npm install
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src/

RUN npm run build

# Ensure storage directory exists
RUN mkdir -p /app/storage/pdfs /app/storage/uploads

EXPOSE 4000

CMD ["sh", "-c", "npx prisma db push --accept-data-loss=false && npx tsx prisma/seed.ts && node dist/server.js"]
