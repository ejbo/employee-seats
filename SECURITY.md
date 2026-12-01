# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through
[GitHub Security Advisories](https://github.com/ejbo/employee-seats/security/advisories/new)
("Report a vulnerability" on the repository's **Security** tab). Do not open a public issue, pull request
or discussion for a security problem.

Include what you can of:

- the affected version or commit, and how it is deployed (Docker, Node, subpath, sign-in method);
- steps to reproduce or a proof of concept;
- the impact you expect (for example: reading another office's data, privilege escalation, account
  takeover, stored XSS through imported data or map labels).

You should get an acknowledgement within a week. Once a fix is ready we will publish an advisory and credit
you unless you prefer to stay anonymous.

## Supported versions

Only the latest release and the `main` branch receive security fixes.

## Scope notes

This app stores an organisation's roster (names, employee numbers, departments, optional emails and phone
numbers) and floor plans. Operators are responsible for:

- serving it over HTTPS and keeping `AUTH_SECRET` private and stable;
- never enabling the development login in production;
- restricting who can reach the database and the upload directory (`UPLOAD_DIR`);
- treating any configured AI provider as a third party that receives uploaded floor plans and photos.

---

## 安全问题报告

请通过 GitHub 仓库 **Security** 页的「Report a vulnerability」（GitHub Security Advisories）私下报告，
不要公开提交 issue 或 PR。请尽量提供受影响的版本、部署方式、复现步骤与影响评估；我们会在一周内回复，修复发布后公开致谢（可匿名）。
