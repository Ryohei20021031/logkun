FROM node:20-slim
WORKDIR /app
COPY package.json kot-relay.js ./
ENV NODE_ENV=production
USER node
CMD ["node", "kot-relay.js"]
