import { APIRequestContext, Page, expect } from '@playwright/test';
import { uniqueEmail } from './testData';

// Test-data setup through Sprinty's REST API. Much faster than clicking through the UI,
// so each test can start from exactly the state it needs (a user, a workspace, a project, tickets).
// The UI tests then only exercise the screen they are about.
export const API_URL = process.env.API_URL || 'http://127.0.0.1:8000/api/v1';
export const PASSWORD = 'Sprinty-Test-123';

export type Session = {
  token: string;
  user: { id: number; name: string; email: string };
  workspace: { id: number; slug: string; name: string };
};
export type Project = { id: number; slug: string; name: string; key: string };
export type Ticket = { id: number; ticket_id: string; title: string; status: string };

export class SprintyApi {
  constructor(private request: APIRequestContext) {}

  private headers(token?: string) {
    return { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  }

  // Sprinty throttles sign-up and login (10 a minute). On a 429, wait for the window and try again.
  private async send(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, data?: object, token?: string) {
    for (let attempt = 0; attempt < 4; attempt++) {
      let res;
      try {
        res = await this.request[method](API_URL + path, { headers: this.headers(token), data });
      } catch (e) {
        // The local PHP server sometimes drops a connection (ECONNRESET) under load: try again once or twice.
        if (attempt < 2 && /ECONNRESET|ECONNREFUSED|socket hang up/.test(String(e))) { await new Promise((r) => setTimeout(r, 2_000)); continue; }
        throw e;
      }
      // 429: throttled, wait for the window. 5xx: the local SQLite database was busy, try again shortly.
      if (res.status() === 429) await new Promise((r) => setTimeout(r, 20_000));
      else if (res.status() >= 500 && attempt < 2) await new Promise((r) => setTimeout(r, 2_000));
      else return res;
    }
    throw new Error(`${method.toUpperCase()} ${path} is still throttled (429)`);
  }

  async call(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, data?: object, token?: string) {
    const res = await this.send(method, path, data, token);
    const text = await res.text();
    expect(res.ok(), `${method.toUpperCase()} ${path} → ${res.status()} ${text}`).toBeTruthy();
    return text ? JSON.parse(text) : {}; // 204 No Content has no body
  }

  // Raw response, for negative API checks (expect a 401/403/422).
  raw(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, data?: object, token?: string) {
    return this.send(method, path, data, token);
  }

  async register(name = 'QA Owner', email = uniqueEmail(), inviteToken?: string): Promise<Session> {
    const body = await this.call('post', '/auth/register', {
      name, email, password: PASSWORD, password_confirmation: PASSWORD,
      ...(inviteToken ? { workspace_invite_token: inviteToken } : {}),
    });
    return { token: body.token, user: body.user, workspace: body.workspace };
  }

  // Kanban by default: every ticket shows on the board straight away (a Scrum project needs an active sprint first).
  async createProject(s: Session, name: string, key: string, type: 'kanban' | 'scrum' = 'kanban'): Promise<Project> {
    const body = await this.call('post', `/workspaces/${s.workspace.id}/projects`, { name, key, type }, s.token);
    return body.project;
  }

  async createTicket(s: Session, p: Project, title: string, extra: Record<string, unknown> = {}): Promise<Ticket> {
    const body = await this.call('post', `/workspaces/${s.workspace.id}/projects/${p.id}/tickets`, { title, ...extra }, s.token);
    return body.ticket;
  }

  async getTicket(s: Session, p: Project, key: string): Promise<any> {
    const body = await this.call('get', `/workspaces/${s.workspace.id}/projects/${p.id}/tickets/${key}`, undefined, s.token);
    return body.ticket;
  }

  // Owner invites someone by email with a role; returns the invitation token.
  async invite(s: Session, email: string, role: string, projectIds: number[] = []): Promise<string> {
    const body = await this.call('post', `/workspaces/${s.workspace.id}/members`, { email, role, project_ids: projectIds }, s.token);
    return body.data.token;
  }

  // A second person joins the owner's workspace with the given role (and the given projects).
  async addMember(owner: Session, name: string, role: string, projectIds: number[] = []): Promise<Session> {
    const email = uniqueEmail(role);
    const token = await this.invite(owner, email, role, projectIds);
    const member = await this.register(name, email, token);
    await this.call('get', `/auth/invitations/${token}/accept`, undefined, member.token);
    return { ...member, workspace: owner.workspace };
  }
}

// Sign the browser in as this session without the login form: Sprinty keeps the token and the
// signed-in state in localStorage ("auth_token" and the persisted "sprinty-auth" store).
export async function signIn(page: Page, api: SprintyApi, s: Session) {
  const { workspaces } = await api.call('get', '/workspaces', undefined, s.token);
  const { user } = await api.call('get', '/me', undefined, s.token);
  const active = workspaces.find((w: { id: number }) => w.id === s.workspace.id) ?? workspaces[0];
  const state = JSON.stringify({
    state: { token: s.token, user, workspaces, activeWorkspace: active, isAuthenticated: true },
    version: 0,
  });
  // Only on the first page load of this tab, so signing out later in the test really signs out.
  await page.addInitScript(([token, st]) => {
    if (sessionStorage.getItem('qa-signed-in')) return;
    sessionStorage.setItem('qa-signed-in', '1');
    localStorage.setItem('auth_token', token);
    localStorage.setItem('sprinty-auth', st);
  }, [s.token, state]);
}

export const boardUrl = (s: Session, p: Project) => `/${s.workspace.slug}/project/${p.slug}/board`;
