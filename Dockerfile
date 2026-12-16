# One container serves the API and the built React site on port 4000.
FROM node:22-alpine
WORKDIR /app

# Skip the in-memory MongoDB download (only used by local dev and tests)
ENV MONGOMS_DISABLE_POSTINSTALL=1

# Install dependencies first so Docker can cache this step
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --include=dev

# Build the React site into client/dist
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000
CMD ["npm", "start"]
