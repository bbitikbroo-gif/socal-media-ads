FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=3000 TITANX_DATA=/data
VOLUME ["/data"]
EXPOSE 3000
CMD ["npm", "start"]
