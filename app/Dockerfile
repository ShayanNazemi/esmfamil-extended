# Only for running on your own computer. Online, the built files are published.
FROM node:24-alpine
WORKDIR /usr/app
COPY package*.json ./
RUN npm ci
COPY . .
CMD ["npm", "run", "dev"]
