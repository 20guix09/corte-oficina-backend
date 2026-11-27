export function postgresAccounts(db) {
  return {
    findById: id => db.prepare("SELECT * FROM users WHERE id=?").get(id),
    findByEmail: email => db.prepare("SELECT * FROM users WHERE email=?").get(email),
    createCompany: (id, name) => db.prepare("INSERT INTO companies VALUES (?,?)").run(id, name),
    createUser: (id, company, name, email, password, role) =>
      db.prepare("INSERT INTO users VALUES (?,?,?,?,?,?)").run(id, company, name, email, password, role),
    listUsers: company => db.prepare("SELECT id,name,email,role FROM users WHERE company_id=?").all(company),
    getPassword: async id => (await db.prepare("SELECT password FROM users WHERE id=? FOR UPDATE").get(id))?.password,
    findRecovery: (hash, now) => db.prepare("SELECT user_id FROM recovery WHERE hash=? AND expires>? FOR UPDATE").get(hash, now),
    async updatePassword(id, password) {
      await db.prepare("UPDATE users SET password=? WHERE id=?").run(password, id);
      await db.prepare("DELETE FROM recovery WHERE user_id=?").run(id);
    },
    clearExpired: now => db.prepare("DELETE FROM sessions WHERE expires<=?").run(now),
    addSession: (hash, user, expires) => db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(hash, user, expires),
    removeSession: hash => db.prepare("DELETE FROM sessions WHERE hash=?").run(hash),
    removeUserSessions: id => db.prepare("DELETE FROM sessions WHERE user_id=?").run(id),
    findSession: (hash, now) => db.prepare("SELECT u.id,u.company_id,u.name,u.email,u.role,c.name AS company FROM sessions s JOIN users u ON u.id=s.user_id JOIN companies c ON c.id=u.company_id WHERE s.hash=? AND s.expires>?").get(hash, now),
  };
}
