// Likes et commentaires : les notifications sont créées par la base (déclencheurs sur
// score_reactions / score_comments → table notifications) et envoyées par push-outbox.
// Cette fonction reste pour les anciennes versions de l'app qui l'appellent encore.
exports.handler = async () => ({ statusCode: 200, body: 'ok' });
