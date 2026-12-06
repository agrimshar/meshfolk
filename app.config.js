// Dynamic layer over app.json. One job: let a development server run the web app without
// server rendering.
//
// app.json sets web.output "static" (each route is rendered to HTML at build time, which is
// what the web build ships). In development that makes Metro server-render every page request
// and re-evaluate the whole server bundle after every file change; with several people
// rebuilding and taking screenshots at once the dev server ran out of memory every few
// minutes. MESHFOLK_WEB_OUTPUT=single serves one client-rendered page instead.
//
//   MESHFOLK_WEB_OUTPUT=single npx expo start --web
//
// Never set it for `expo export`: the shipped web build stays static.
module.exports = ({ config }) => {
  const output = process.env.MESHFOLK_WEB_OUTPUT;
  if (output === 'single' || output === 'static') {
    return { ...config, web: { ...config.web, output } };
  }
  return config;
};
