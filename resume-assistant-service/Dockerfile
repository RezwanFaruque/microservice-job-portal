FROM node:20.11-alpine

WORKDIR /resume-assistant-service

COPY package*.json ./

RUN npm install

COPY . .

EXPOSE 5002

CMD ["npm", "start"]
