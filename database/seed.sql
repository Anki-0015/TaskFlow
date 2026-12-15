-- Demo data. IDs are resolved from usernames and inserted rows, so this works
-- whatever IDs already exist (for example, after a bootstrap administrator).
-- Load it once into a database prepared by `npm run db:setup`.
USE taskflow;

INSERT IGNORE INTO users (name, username, email, password, role) VALUES
('Alice Johnson',  'alice', 'alice@taskflow.dev', '$2b$10$VbMsNCBKpLeiUmcLJiEOHuOJxpL01UiVzALZkJTAMzrAiIoMfMSUm', 'member'),
('Bob Smith',      'bob',   'bob@taskflow.dev',   '$2b$10$VbMsNCBKpLeiUmcLJiEOHuOJxpL01UiVzALZkJTAMzrAiIoMfMSUm', 'member'),
('Carol Williams', 'carol', 'carol@taskflow.dev', '$2b$10$VbMsNCBKpLeiUmcLJiEOHuOJxpL01UiVzALZkJTAMzrAiIoMfMSUm', 'member'),
('David Lee',      'david', 'david@taskflow.dev', '$2b$10$VbMsNCBKpLeiUmcLJiEOHuOJxpL01UiVzALZkJTAMzrAiIoMfMSUm', 'member'),
('Eva Martinez',   'eva',   'eva@taskflow.dev',   '$2b$10$VbMsNCBKpLeiUmcLJiEOHuOJxpL01UiVzALZkJTAMzrAiIoMfMSUm', 'member'),
('Frank Chen',     'frank', 'frank@taskflow.dev', '$2b$10$VbMsNCBKpLeiUmcLJiEOHuOJxpL01UiVzALZkJTAMzrAiIoMfMSUm', 'member'),
('Grace Kim',      'grace', 'grace@taskflow.dev', '$2b$10$VbMsNCBKpLeiUmcLJiEOHuOJxpL01UiVzALZkJTAMzrAiIoMfMSUm', 'member');

SET @alice = (SELECT id FROM users WHERE username = 'alice'),
    @bob = (SELECT id FROM users WHERE username = 'bob'),
    @carol = (SELECT id FROM users WHERE username = 'carol'),
    @david = (SELECT id FROM users WHERE username = 'david'),
    @eva = (SELECT id FROM users WHERE username = 'eva'),
    @frank = (SELECT id FROM users WHERE username = 'frank'),
    @grace = (SELECT id FROM users WHERE username = 'grace');

INSERT INTO projects (name, description, start_date, end_date, status, created_by) VALUES
('Website Redesign', 'Complete overhaul of the company marketing website with new branding and improved UX.', '2026-09-01', '2026-12-31', 'ACTIVE', @alice);
SET @p1 = LAST_INSERT_ID();

INSERT INTO projects (name, description, start_date, end_date, status, created_by) VALUES
('Mobile App MVP', 'Build the first release of the iOS and Android mobile application.', '2026-10-01', '2027-02-28', 'PLANNING', @alice);
SET @p2 = LAST_INSERT_ID();

INSERT INTO projects (name, description, start_date, end_date, status, created_by) VALUES
('API Integration Layer', 'Develop the middleware layer connecting all internal micro-services.', '2026-08-15', '2026-11-30', 'ACTIVE', @bob);
SET @p3 = LAST_INSERT_ID();

INSERT INTO projects (name, description, start_date, end_date, status, created_by) VALUES
('Marketing Campaign Q4', 'Digital marketing push for the holiday season across email, social, and paid ads.', '2026-10-15', '2026-12-25', 'PLANNING', @alice);
SET @p4 = LAST_INSERT_ID();

INSERT INTO projects (name, description, start_date, end_date, status, created_by) VALUES
('Legacy System Migration', 'Migrate the old monolithic application to a micro-services architecture on Kubernetes.', '2026-07-01', '2026-10-01', 'COMPLETED', @alice);
SET @p5 = LAST_INSERT_ID();

INSERT INTO projects (name, description, start_date, end_date, status, created_by) VALUES
('Data Analytics Dashboard', 'Internal BI dashboard surfacing KPIs for product, sales, and support teams.', '2026-09-15', '2027-01-31', 'ON_HOLD', @bob);
SET @p6 = LAST_INSERT_ID();

-- Owners are listed as managers, as the app does when it creates a project.
INSERT INTO project_members (project_id, user_id, role) VALUES
(@p1, @alice, 'MANAGER'),
(@p2, @alice, 'MANAGER'),
(@p3, @bob, 'MANAGER'),
(@p4, @alice, 'MANAGER'),
(@p5, @alice, 'MANAGER'),
(@p6, @bob, 'MANAGER'),
(@p1, @carol, 'MEMBER'),
(@p1, @david, 'MEMBER'),
(@p1, @frank, 'VIEWER'),
(@p1, @grace, 'VIEWER'),
(@p2, @eva, 'MEMBER'),
(@p2, @frank, 'MEMBER'),
(@p3, @carol, 'MEMBER'),
(@p3, @david, 'MEMBER'),
(@p3, @grace, 'VIEWER'),
(@p4, @eva, 'MEMBER'),
(@p4, @grace, 'MEMBER'),
(@p5, @bob, 'MEMBER'),
(@p5, @david, 'MEMBER'),
(@p5, @frank, 'MEMBER'),
(@p6, @eva, 'MEMBER'),
(@p6, @frank, 'MEMBER');

INSERT INTO project_invitations (project_id, invited_user_id, invited_by, role, status, responded_at) VALUES
(@p1, @eva, @alice, 'MEMBER', 'PENDING', NULL),
(@p2, @grace, @alice, 'MEMBER', 'PENDING', NULL),
(@p3, @frank, @bob, 'VIEWER', 'PENDING', NULL),
(@p4, @carol, @alice, 'MEMBER', 'PENDING', NULL),
(@p1, @frank, @alice, 'VIEWER', 'ACCEPTED', '2026-09-05 10:00:00'),
(@p3, @carol, @bob, 'MEMBER', 'ACCEPTED', '2026-08-20 09:30:00'),
(@p5, @david, @alice, 'MEMBER', 'ACCEPTED', '2026-07-03 14:00:00'),
(@p2, @david, @alice, 'MEMBER', 'DECLINED', '2026-10-03 11:45:00'),
(@p6, @carol, @bob, 'MEMBER', 'DECLINED', '2026-09-17 16:20:00');

-- Completed tasks are stamped on their due date so dashboard trends have data.
INSERT INTO tasks (project_id, title, description, priority, status, due_date, completed_at, created_by, assigned_to) VALUES
(@p1, 'Design homepage wireframes', 'Create high-fidelity Figma wireframes for the new homepage layout.', 'HIGH', 'COMPLETED', '2026-09-15', '2026-09-15 17:00:00', @alice, @carol),
(@p1, 'Implement responsive navbar', 'Build a fully responsive top navigation component in React with mobile drawer.', 'HIGH', 'COMPLETED', '2026-09-20', '2026-09-20 17:00:00', @alice, @david),
(@p1, 'Build hero section', 'Animated hero banner with CTA buttons, background gradient, and video fallback.', 'MEDIUM', 'IN_PROGRESS', '2026-10-10', NULL, @alice, @carol),
(@p1, 'SEO meta-tag setup', 'Add proper meta, Open Graph, Twitter Card, and JSON-LD structured-data tags.', 'LOW', 'TODO', '2026-10-20', NULL, @alice, NULL),
(@p1, 'Cross-browser testing', 'Verify layout and interactions on Chrome, Firefox, Safari, and Edge.', 'MEDIUM', 'TODO', '2026-11-10', NULL, @alice, @david),
(@p1, 'Performance audit', 'Run Lighthouse and fix issues to achieve a score of 90+ on all metrics.', 'HIGH', 'TODO', '2026-11-20', NULL, @alice, @carol),
(@p1, 'Accessibility review', 'Ensure WCAG 2.1 AA compliance — keyboard nav, ARIA roles, colour contrast.', 'MEDIUM', 'TODO', '2026-11-25', NULL, @alice, NULL),
(@p2, 'Define app architecture', 'Document tech stack, folder structure, navigation library, and state management.', 'HIGH', 'IN_PROGRESS', '2026-10-15', NULL, @alice, @eva),
(@p2, 'Authentication screens', 'Design and implement login, register, and forgot-password screens.', 'HIGH', 'TODO', '2026-10-25', NULL, @alice, @frank),
(@p2, 'Push notification setup', 'Integrate Firebase Cloud Messaging; handle foreground and background payloads.', 'MEDIUM', 'TODO', '2026-11-10', NULL, @alice, NULL),
(@p2, 'Offline mode support', 'Cache API responses with React Query and sync when connectivity is restored.', 'LOW', 'TODO', '2026-11-30', NULL, @alice, @eva),
(@p2, 'App Store submission prep', 'Prepare screenshots, privacy policy, age rating, and TestFlight build.', 'HIGH', 'TODO', '2027-01-31', NULL, @alice, @frank),
(@p3, 'OAuth service integration', 'Connect third-party OAuth 2.0 provider; handle token refresh lifecycle.', 'HIGH', 'COMPLETED', '2026-09-01', '2026-09-01 17:00:00', @bob, @david),
(@p3, 'Rate-limiting middleware', 'Implement Redis-based sliding-window rate limiting on all public endpoints.', 'HIGH', 'IN_PROGRESS', '2026-10-05', NULL, @bob, @carol),
(@p3, 'OpenAPI 3.0 documentation', 'Write complete spec for every endpoint; publish via Swagger UI.', 'MEDIUM', 'TODO', '2026-10-20', NULL, @bob, @david),
(@p3, 'Webhook event system', 'Build a reliable outbound webhook dispatcher with retry and delivery logs.', 'HIGH', 'TODO', '2026-11-01', NULL, @bob, @carol),
(@p3, 'Integration test suite', 'Achieve 80%+ branch coverage on all service adapters using Jest and Supertest.', 'MEDIUM', 'TODO', '2026-11-15', NULL, @bob, NULL),
(@p4, 'Content calendar', 'Plan Oct-Dec social-media post schedule across LinkedIn, Twitter, and Instagram.', 'MEDIUM', 'IN_PROGRESS', '2026-10-20', NULL, @alice, @eva),
(@p4, 'Email template design', 'Design responsive HTML email templates for campaign newsletters (3 variants).', 'HIGH', 'TODO', '2026-10-25', NULL, @alice, @grace),
(@p4, 'Paid-ads creative assets', 'Produce static and animated banner assets in all required ad-network sizes.', 'HIGH', 'TODO', '2026-11-05', NULL, @alice, @eva),
(@p4, 'UTM tracking setup', 'Configure UTM parameters and verify Google Analytics 4 event tracking.', 'LOW', 'TODO', '2026-11-10', NULL, @alice, NULL),
(@p4, 'Post-campaign report template', 'Build a Looker Studio template for end-of-campaign performance reporting.', 'LOW', 'TODO', '2026-12-20', NULL, @alice, @grace),
(@p5, 'Audit existing codebase', 'Document all modules, third-party libraries, and inter-service dependencies.', 'HIGH', 'COMPLETED', '2026-07-15', '2026-07-15 17:00:00', @alice, @david),
(@p5, 'Database schema migration', 'Extract and migrate relational data into separate per-service databases.', 'HIGH', 'COMPLETED', '2026-08-30', '2026-08-30 17:00:00', @alice, @bob),
(@p5, 'Containerise services', 'Dockerise every micro-service and publish images to the internal registry.', 'HIGH', 'COMPLETED', '2026-09-15', '2026-09-15 17:00:00', @alice, @frank),
(@p5, 'Deploy to Kubernetes cluster', 'Apply Helm charts, validate rolling updates, and confirm zero-downtime deploys.', 'HIGH', 'COMPLETED', '2026-09-30', '2026-09-30 17:00:00', @alice, @david),
(@p5, 'Decommission monolith', 'Redirect traffic, archive the repo, and shut down old infrastructure.', 'MEDIUM', 'COMPLETED', '2026-10-01', '2026-10-01 17:00:00', @alice, @bob),
(@p6, 'Requirements gathering', 'Run discovery sessions with product, sales, and support leads to capture KPIs.', 'HIGH', 'COMPLETED', '2026-09-30', '2026-09-30 17:00:00', @bob, @eva),
(@p6, 'Data-warehouse schema design', 'Model fact and dimension tables in BigQuery for the core reporting entities.', 'HIGH', 'IN_PROGRESS', '2026-10-20', NULL, @bob, @frank),
(@p6, 'Dashboard UI prototyping', 'Build low-fidelity prototype in Figma; collect stakeholder sign-off.', 'MEDIUM', 'TODO', '2026-11-15', NULL, @bob, @eva),
(@p6, 'Embed Looker Studio reports', 'Integrate pre-built Looker Studio reports inside the internal portal via iframe.', 'LOW', 'TODO', '2026-12-01', NULL, @bob, NULL);
