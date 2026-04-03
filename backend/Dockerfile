FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=development

COPY package*.json ./
RUN npm ci
COPY --from=build /app ./

EXPOSE 3001
CMD ["node", "dist/main.js"]
