FROM node:20-alpine

WORKDIR /app

# Install dependencies first (cached layer)
COPY package*.json ./
RUN npm ci --only=production

# Copy source
COPY src/ ./src/
COPY .env.example .env.example

# Create runtime dirs
RUN mkdir -p uploads logs

# Non-root user for security
RUN addgroup -S lex && adduser -S lex -G lex && chown -R lex:lex /app
USER lex

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s \
  CMD wget -qO- http://localhost:3000/health || exit 1

CMD ["node", "src/app.js"]
