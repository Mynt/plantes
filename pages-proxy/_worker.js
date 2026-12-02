// Cloudflare Pages front door for plantes.profedejardineria.com. The domain's DNS
// is not on Cloudflare, and only Pages accepts a subdomain through a plain CNAME,
// so every request is handed to the `plantes` Worker through a service binding.
export default {
	fetch(request, env) {
		return env.APP.fetch(request);
	},
};
