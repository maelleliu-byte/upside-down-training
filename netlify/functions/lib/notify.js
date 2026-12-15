// Centre de notifications : on écrit dans la table `notifications` (boîte de réception de l'app).
// L'envoi push est fait par la fonction planifiée push-outbox (toutes les 2 min), qui respecte
// les préférences de chacun (notification_prefs). Une notif avec le même tag pas encore envoyée est remplacée.
async function notify(sb, userId, n) {
  if (!userId) return;
  if (n.tag) {
    const { data: ex } = await sb.from('notifications').select('id').eq('user_id', userId).eq('tag', n.tag).is('pushed_at', null).limit(1);
    if (ex && ex.length) {
      await sb.from('notifications').update({ title: n.title, body: n.body || '', url: n.url || null, updated_at: new Date().toISOString(), read_at: null }).eq('id', ex[0].id);
      return;
    }
  }
  await sb.from('notifications').insert({ user_id: userId, kind: n.kind, title: n.title, body: n.body || '', url: n.url || null, tag: n.tag || null, actor_id: n.actor || null });
}
module.exports = { notify };
