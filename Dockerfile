FROM node:24-slim
WORKDIR /app

# tsx is a devDependency but runs the server, so install everything
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8787
EXPOSE 8787

# Railway sets PORT; FRONTLINJE_DB should point at the mounted volume (/data/frontlinje.db)
CMD ["node", "--import", "tsx", "server/main.ts"]
