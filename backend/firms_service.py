"""
Servicio multi-estudio, roles, permisos granulares, directorio de clientes,
auditoría de cambios y supervisión de chats IA para LUSTI.

Persiste la configuración organizacional y bitácoras en Supabase Cloud Storage
mediante SUPABASE_SERVICE_ROLE_KEY y consulta/actualiza tablas Postgres (cases,
case_chats, global_chats, case_shares) y Auth Admin con verificación estricta
de permisos en el servidor.
"""
from __future__ import annotations

import asyncio
import json
import os
import time
import uuid
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import HTTPException

from auth import CurrentUser

SUPER_ADMIN_EMAILS = {
    "bautistaluis989@gmail.com",
    "hola.vecopa@gmail.com",
    "admin@lusti.pe",
}

DEFAULT_MAX_MEMBERS_BY_PLAN = {
    "basico": 0,
    "profesional": 5,
    "estudio": 25,
}

DEFAULT_PERMISSIONS_BY_ROLE: dict[str, dict[str, bool]] = {
    "super_admin": {
        "canCreateCases": True,
        "canEditCases": True,
        "canManageDates": True,
        "canUploadDocs": True,
        "canDeleteDocsOrNotes": True,
        "canDeleteCases": True,
        "canShareCases": True,
    },
    "firm_admin": {
        "canCreateCases": True,
        "canEditCases": True,
        "canManageDates": True,
        "canUploadDocs": True,
        "canDeleteDocsOrNotes": True,
        "canDeleteCases": True,
        "canShareCases": True,
    },
    "independent": {
        "canCreateCases": True,
        "canEditCases": True,
        "canManageDates": True,
        "canUploadDocs": True,
        "canDeleteDocsOrNotes": True,
        "canDeleteCases": True,
        "canShareCases": True,
    },
    "lawyer": {
        "canCreateCases": True,
        "canEditCases": True,
        "canManageDates": True,
        "canUploadDocs": True,
        "canDeleteDocsOrNotes": True,
        "canDeleteCases": False,
        "canShareCases": True,
    },
    "intern": {
        "canCreateCases": False,
        "canEditCases": True,
        "canManageDates": True,
        "canUploadDocs": True,
        "canDeleteDocsOrNotes": False,
        "canDeleteCases": False,
        "canShareCases": False,
    },
}

ROLE_LABELS = {
    "super_admin": "Super Admin LUSTI",
    "firm_admin": "Admin del Estudio",
    "lawyer": "Abogado",
    "intern": "Practicante",
    "independent": "Independiente",
}

DEFAULT_PLANS_FALLBACK = [
    {
        "id": "basico",
        "name": "Plan Básico",
        "maxCases": 10,
        "maxMembers": 0,
        "modules": ["dashboard", "library", "ai-chat", "elperuano"],
        "allowedAgents": ["civis", "penalis", "laboris"],
        "allowedModels": ["groq", "bluesminds"],
    },
    {
        "id": "profesional",
        "name": "Plan Profesional",
        "maxCases": 100,
        "maxMembers": 5,
        "modules": ["dashboard", "library", "ai-chat", "calendar", "elperuano", "document-export"],
        "allowedAgents": ["civis", "penalis", "laboris", "familia", "constitutio", "adminis", "tributum", "procesalis", "redactor-forense"],
        "allowedModels": ["groq", "bluesminds", "deepseek-flash"],
    },
    {
        "id": "estudio",
        "name": "Plan Estudio Jurídico",
        "maxCases": 9999,
        "maxMembers": 25,
        "modules": ["dashboard", "library", "ai-chat", "calendar", "elperuano", "drive", "document-export"],
        "allowedAgents": ["all"],
        "allowedModels": ["groq", "bluesminds", "deepseek-flash", "deepseek-pro"],
    },
]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _supabase_cfg() -> tuple[str, str]:
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        raise HTTPException(500, "Supabase no está configurado en el backend (SUPABASE_URL / SERVICE_ROLE_KEY).")
    return url, key


def _service_headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    _, key = _supabase_cfg()
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
    }
    if extra:
        headers.update(extra)
    return headers


def is_user_super_admin(user: CurrentUser) -> bool:
    email = (user.email or "").strip().lower()
    if email in SUPER_ADMIN_EMAILS:
        return True
    role = (user.app_metadata or {}).get("role") or (user.raw_claims or {}).get("user_metadata", {}).get("role")
    return str(role or "").lower() == "superadmin"


async def read_storage_json(path: str) -> Any | None:
    url, key = _supabase_cfg()
    clean_path = path.lstrip("/")
    bust = time.time_ns()
    auth_url = f"{url}/storage/v1/object/authenticated/case-documents/{clean_path}?t={bust}"
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            auth_url,
            headers={
                "apikey": key,
                "Authorization": f"Bearer {key}",
                "Cache-Control": "no-cache",
            },
        )
        if resp.status_code == 200:
            try:
                return resp.json()
            except Exception:
                return None
    return None


async def write_storage_json(path: str, data: Any) -> str:
    url, key = _supabase_cfg()
    clean_path = path.lstrip("/")
    payload = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
    target = f"{url}/storage/v1/object/case-documents/{clean_path}"
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "cache-control": "no-cache, max-age=0",
        "x-upsert": "true",
    }
    async with httpx.AsyncClient(timeout=25) as client:
        resp = await client.post(target, headers=headers, content=payload)
        if resp.status_code not in (200, 201):
            resp = await client.put(target, headers=headers, content=payload)
            if resp.status_code not in (200, 201):
                raise HTTPException(resp.status_code, f"Error al guardar en Supabase: {resp.text}")
    return f"{url}/storage/v1/object/public/case-documents/{clean_path}"


def _normalize_permissions(role: str, raw_perms: dict[str, Any] | None) -> dict[str, bool]:
    defaults = dict(DEFAULT_PERMISSIONS_BY_ROLE.get(role, DEFAULT_PERMISSIONS_BY_ROLE["intern"]))
    if isinstance(raw_perms, dict):
        for k in defaults:
            if k in raw_perms:
                defaults[k] = bool(raw_perms[k])
    return defaults


async def load_firms() -> list[dict[str, Any]]:
    data = await read_storage_json("system/firms.json")
    return data if isinstance(data, list) else []


async def save_firms(firms: list[dict[str, Any]]) -> None:
    await write_storage_json("system/firms.json", firms)


async def load_suspended_emails() -> dict[str, dict[str, Any]]:
    data = await read_storage_json("system/suspended_users.json")
    return data if isinstance(data, dict) else {}


async def save_suspended_emails(data: dict[str, dict[str, Any]]) -> None:
    await write_storage_json("system/suspended_users.json", data)


async def load_plans_list() -> list[dict[str, Any]]:
    data = await read_storage_json("system/subscription_plans.json")
    plans = data if isinstance(data, list) and len(data) > 0 else DEFAULT_PLANS_FALLBACK
    normalized = []
    for p in plans:
        item = dict(p)
        if "maxMembers" not in item or item["maxMembers"] is None:
            item["maxMembers"] = DEFAULT_MAX_MEMBERS_BY_PLAN.get(item.get("id"), 1)
        normalized.append(item)
    return normalized


async def load_user_plans_map() -> dict[str, str]:
    data = await read_storage_json("system/user_plans.json")
    return data if isinstance(data, dict) else {}


async def save_user_plans_map(data: dict[str, str]) -> None:
    await write_storage_json("system/user_plans.json", data)


async def list_auth_users() -> list[dict[str, Any]]:
    url, _ = _supabase_cfg()
    headers = _service_headers()
    users: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=20) as client:
        page = 1
        while page <= 5:
            resp = await client.get(
                f"{url}/auth/v1/admin/users",
                params={"page": page, "per_page": 1000},
                headers=headers,
            )
            if resp.status_code != 200:
                break
            batch = resp.json().get("users") or []
            users.extend(batch)
            if len(batch) < 1000:
                break
            page += 1
    return users


async def find_auth_user_by_email(email: str) -> dict[str, Any] | None:
    target = email.strip().lower()
    for u in await list_auth_users():
        if (u.get("email") or "").strip().lower() == target:
            return u
    return None


async def ensure_auth_user(
    email: str,
    password: str | None = None,
    full_name: str = "",
    company: str = "",
) -> tuple[dict[str, Any], bool]:
    """Busca un usuario en Supabase Auth por correo o lo crea si se proporcionó contraseña."""
    clean_email = email.strip().lower()
    existing = await find_auth_user_by_email(clean_email)
    if existing:
        return existing, False

    if not password or len(password.strip()) < 6:
        raise HTTPException(
            400,
            f"El correo '{clean_email}' aún no tiene cuenta en LUSTI. Ingresa una contraseña inicial (mínimo 6 caracteres) para crear su cuenta al instante.",
        )

    url, _ = _supabase_cfg()
    headers = _service_headers({"Content-Type": "application/json"})
    payload = {
        "email": clean_email,
        "password": password.strip(),
        "email_confirm": True,
        "user_metadata": {
            "full_name": full_name.strip() or clean_email.split("@")[0],
            "company": company.strip(),
        },
    }
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(f"{url}/auth/v1/admin/users", headers=headers, json=payload)
    if resp.status_code not in (200, 201):
        raise HTTPException(resp.status_code, f"No se pudo crear el usuario en Supabase Auth: {resp.text}")
    return resp.json(), True


def _get_plan_obj(plans: list[dict[str, Any]], plan_id: str | None) -> dict[str, Any]:
    if plan_id:
        for p in plans:
            if p.get("id") == plan_id:
                return p
    return next((p for p in plans if p.get("id") == "basico"), plans[0])


def _get_firm_seat_limit(firm: dict[str, Any], plan_obj: dict[str, Any]) -> int:
    if firm.get("customMaxMembers") is not None:
        try:
            return int(firm["customMaxMembers"])
        except (TypeError, ValueError):
            pass
    try:
        return int(plan_obj.get("maxMembers", DEFAULT_MAX_MEMBERS_BY_PLAN.get(plan_obj.get("id"), 0)))
    except (TypeError, ValueError):
        return 0


def _firm_member_user_ids(firm: dict[str, Any]) -> set[str]:
    ids: set[str] = set()
    if firm.get("ownerUserId"):
        ids.add(str(firm["ownerUserId"]))
    for m in firm.get("members") or []:
        if m.get("userId"):
            ids.add(str(m["userId"]))
    return ids


async def resolve_user_context(user: CurrentUser) -> dict[str, Any]:
    email = (user.email or "").strip().lower()
    user_id = str(user.user_id)
    is_sa = is_user_super_admin(user)

    firms = await load_firms()
    plans = await load_plans_list()
    user_plans = await load_user_plans_map()
    suspended_map = await load_suspended_emails()

    suspended_info = suspended_map.get(email)
    is_suspended = bool(suspended_info and suspended_info.get("suspended"))

    matched_firm: dict[str, Any] | None = None
    matched_member: dict[str, Any] | None = None
    role = "super_admin" if is_sa else "independent"
    firms_dirty = False

    # Buscar primero si es dueño (Admin del Estudio) o miembro asociado
    for firm in firms:
        owner_id = str(firm.get("ownerUserId") or "")
        owner_email = (firm.get("ownerEmail") or "").strip().lower()
        if (owner_id and owner_id == user_id) or (owner_email and owner_email == email):
            matched_firm = firm
            if owner_id != user_id:
                firm["ownerUserId"] = user_id
                firms_dirty = True
            if not is_sa:
                role = "firm_admin"
            break

        for m in firm.get("members") or []:
            m_uid = str(m.get("userId") or "")
            m_email = (m.get("email") or "").strip().lower()
            if (m_uid and m_uid == user_id) or (m_email and m_email == email):
                matched_firm = firm
                matched_member = m
                if m_uid != user_id:
                    m["userId"] = user_id
                    firms_dirty = True
                if not is_sa:
                    role = m.get("role") if m.get("role") in ("lawyer", "intern") else "lawyer"
                break
        if matched_firm:
            break

    if firms_dirty:
        try:
            await save_firms(firms)
        except Exception:
            pass

    if matched_firm and not matched_firm.get("active", True) and not is_sa:
        is_suspended = True
    if matched_member and not matched_member.get("active", True) and not is_sa:
        is_suspended = True

    # Plan efectivo
    if is_sa:
        plan_id = "estudio"
    elif matched_firm:
        plan_id = matched_firm.get("planId") or user_plans.get(matched_firm.get("ownerEmail", "").lower()) or "basico"
    else:
        plan_id = user_plans.get(email) or user_plans.get(user_id) or "basico"

    effective_plan = _get_plan_obj(plans, plan_id)
    if is_sa:
        effective_plan = {**effective_plan, "isSuperAdminActive": True}

    if is_sa:
        permissions = dict(DEFAULT_PERMISSIONS_BY_ROLE["super_admin"])
    elif role == "firm_admin":
        permissions = dict(DEFAULT_PERMISSIONS_BY_ROLE["firm_admin"])
    elif matched_member:
        permissions = _normalize_permissions(role, matched_member.get("permissions"))
    else:
        permissions = dict(DEFAULT_PERMISSIONS_BY_ROLE["independent"])

    display_name = ""
    raw_meta = (user.raw_claims or {}).get("user_metadata") or {}
    if isinstance(raw_meta, dict):
        display_name = raw_meta.get("full_name") or raw_meta.get("name") or ""
    if not display_name and matched_member:
        display_name = matched_member.get("name") or ""
    if not display_name and matched_firm and role == "firm_admin":
        display_name = matched_firm.get("ownerName") or ""
    if not display_name:
        display_name = email.split("@")[0] if email else "Usuario"

    seat_limit = _get_firm_seat_limit(matched_firm, effective_plan) if matched_firm else 0
    active_members_count = len(matched_firm.get("members") or []) if matched_firm else 0

    return {
        "userId": user_id,
        "email": email,
        "displayName": display_name,
        "role": role,
        "roleLabel": ROLE_LABELS.get(role, role),
        "isSuperAdmin": is_sa,
        "isSuspended": is_suspended,
        "firm": _sanitize_firm_for_role(matched_firm, role, is_sa) if matched_firm else None,
        "rawFirm": matched_firm,
        "member": matched_member,
        "effectivePlan": effective_plan,
        "permissions": permissions,
        "caseScope": matched_member.get("caseScope", "selected") if matched_member else "all",
        "allowedCaseIds": matched_member.get("allowedCaseIds", []) if matched_member else [],
        "seatLimit": seat_limit,
        "seatCount": active_members_count,
    }


def _sanitize_firm_for_role(firm: dict[str, Any] | None, role: str, is_sa: bool) -> dict[str, Any] | None:
    if not firm:
        return None
    if is_sa or role == "firm_admin":
        return firm
    # Miembros ven datos básicos del estudio sin listado completo de permisos ajenos
    return {
        "id": firm.get("id"),
        "name": firm.get("name"),
        "ruc": firm.get("ruc", ""),
        "planId": firm.get("planId"),
        "ownerEmail": firm.get("ownerEmail"),
        "ownerName": firm.get("ownerName"),
        "active": firm.get("active", True),
    }


# =============================================================================
# Auditoría de Cambios (Inmutable en Supabase Cloud Storage por Estudio/Cuenta)
# =============================================================================

def _audit_path(firm_id: str | None, user_id: str) -> str:
    if firm_id:
        return f"system/audit/firm_{firm_id}.json"
    return f"system/audit/user_{user_id}.json"


async def append_audit_event(
    ctx: dict[str, Any],
    *,
    action: str,
    case_id: str | None = None,
    case_name: str | None = None,
    summary: str = "",
    changes: list[dict[str, Any]] | None = None,
    firm_id_override: str | None = None,
) -> dict[str, Any]:
    firm_id = firm_id_override or (ctx.get("rawFirm") or {}).get("id")
    path = _audit_path(firm_id, ctx["userId"])
    entries = await read_storage_json(path)
    if not isinstance(entries, list):
        entries = []

    entry = {
        "id": f"aud_{uuid.uuid4().hex[:12]}",
        "firmId": firm_id,
        "caseId": case_id,
        "caseName": case_name or "",
        "actorUserId": ctx["userId"],
        "actorEmail": ctx["email"],
        "actorName": ctx["displayName"],
        "actorRole": ctx["role"],
        "actorRoleLabel": ctx["roleLabel"],
        "action": action,
        "summary": summary,
        "changes": changes or [],
        "createdAt": _now_iso(),
    }
    updated = [entry, *entries][:1000]
    await write_storage_json(path, updated)
    return entry


async def get_audit_logs(
    ctx: dict[str, Any],
    *,
    case_id: str | None = None,
    actor_email: str | None = None,
    limit: int = 200,
) -> list[dict[str, Any]]:
    firm = ctx.get("rawFirm")
    path = _audit_path(firm["id"] if firm else None, ctx["userId"])
    entries = await read_storage_json(path)
    if not isinstance(entries, list):
        return []

    filtered = entries
    if case_id:
        filtered = [e for e in filtered if e.get("caseId") == case_id]
    if actor_email:
        clean = actor_email.strip().lower()
        filtered = [e for e in filtered if (e.get("actorEmail") or "").lower() == clean]
    return filtered[:max(1, min(limit, 1000))]


# =============================================================================
# Expedientes Multi-Estudio, Permisos Granulares y Diff de Auditoría
# =============================================================================

async def _fetch_all_cases_raw() -> list[dict[str, Any]]:
    url, _ = _supabase_cfg()
    headers = _service_headers()
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.get(
            f"{url}/rest/v1/cases",
            params={"select": "*", "order": "last_update.desc", "limit": "5000"},
            headers=headers,
        )
    if resp.status_code != 200:
        raise HTTPException(resp.status_code, f"Error leyendo expedientes desde Supabase: {resp.text}")
    data = resp.json()
    return data if isinstance(data, list) else []


async def _fetch_case_by_id_raw(case_id: str) -> dict[str, Any] | None:
    url, _ = _supabase_cfg()
    headers = _service_headers()
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{url}/rest/v1/cases",
            params={"select": "*", "id": f"eq.{case_id}", "limit": "1"},
            headers=headers,
        )
    if resp.status_code != 200:
        return None
    rows = resp.json()
    return rows[0] if isinstance(rows, list) and rows else None


async def _fetch_shared_case_ids(email: str) -> dict[str, str]:
    url, _ = _supabase_cfg()
    headers = _service_headers()
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{url}/rest/v1/case_shares",
            params={"select": "case_id,role", "shared_with_email": f"eq.{email.lower()}"},
            headers=headers,
        )
    if resp.status_code != 200:
        return {}
    rows = resp.json() or []
    return {r["case_id"]: r.get("role", "lector") for r in rows if r.get("case_id")}


def _resolve_owner_display(case_row: dict[str, Any], users_by_id: dict[str, dict[str, Any]]) -> tuple[str, str]:
    meta = case_row.get("metadata") or {}
    if isinstance(meta, dict):
        if meta.get("created_by_name") or meta.get("created_by_email"):
            return meta.get("created_by_name", ""), meta.get("created_by_email", "")
    uid = str(case_row.get("user_id") or "")
    u = users_by_id.get(uid)
    if u:
        u_meta = u.get("user_metadata") or {}
        name = u_meta.get("full_name") or u_meta.get("name") or (u.get("email") or "").split("@")[0]
        return name, u.get("email") or ""
    return "", ""


def _enrich_case_row(
    row: dict[str, Any],
    ctx: dict[str, Any],
    users_by_id: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    owner_name, owner_email = _resolve_owner_display(row, users_by_id)
    meta = dict(row.get("metadata") or {})
    meta.setdefault("created_by_name", owner_name)
    meta.setdefault("created_by_email", owner_email)
    return {
        **row,
        "metadata": meta,
        "_permissions": ctx["permissions"],
        "_isOwner": str(row.get("user_id") or "") == ctx["userId"] or ctx["role"] == "firm_admin",
    }


def _can_user_access_case(row: dict[str, Any], ctx: dict[str, Any], shared_map: dict[str, str]) -> bool:
    case_id = str(row.get("id") or "")
    case_uid = str(row.get("user_id") or "")
    meta = row.get("metadata") or {}
    case_firm_id = meta.get("firm_id") if isinstance(meta, dict) else None

    if case_uid == ctx["userId"]:
        return True
    if case_id in shared_map:
        return True

    firm = ctx.get("rawFirm")
    if firm:
        firm_ids = _firm_member_user_ids(firm)
        belongs_to_firm = (case_firm_id == firm["id"]) or (case_uid in firm_ids)
        if belongs_to_firm:
            if ctx["role"] == "firm_admin":
                return True
            if ctx.get("caseScope") == "all":
                return True
            if case_id in (ctx.get("allowedCaseIds") or []):
                return True
    return False


async def list_accessible_cases(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    if ctx["isSuspended"]:
        raise HTTPException(403, "Tu cuenta se encuentra suspendida. Contacta al administrador.")

    all_rows = await _fetch_all_cases_raw()
    shared_map = await _fetch_shared_case_ids(ctx["email"])
    auth_users = await list_auth_users()
    users_by_id = {str(u.get("id")): u for u in auth_users}

    visible: list[dict[str, Any]] = []
    for row in all_rows:
        if _can_user_access_case(row, ctx, shared_map):
            visible.append(_enrich_case_row(row, ctx, users_by_id))
    return visible


def _compute_case_diff(old_row: dict[str, Any], new_payload: dict[str, Any]) -> tuple[list[dict[str, Any]], set[str]]:
    """Calcula cambios puntuales entre la versión previa y la nueva, y qué permisos requiere."""
    changes: list[dict[str, Any]] = []
    required_perms: set[str] = set()

    field_labels = {
        "client_name": "Cliente",
        "dni": "DNI/RUC",
        "type": "Materia",
        "status": "Estado",
        "urgency": "Urgencia",
        "summary": "Resumen",
        "latest_progress": "Último avance",
        "hearing_link": "Enlace de audiencia",
        "counterparty": "Contraparte",
        "judge": "Juez",
        "specialist": "Especialista",
        "cuaderno": "Cuaderno",
        "escrito_nro": "Nro. de Escrito",
    }

    for col, label in field_labels.items():
        if col not in new_payload:
            continue
        old_val = str(old_row.get(col) or "").strip()
        new_val = str(new_payload.get(col) or "").strip()
        if old_val != new_val:
            required_perms.add("canEditCases")
            changes.append({
                "field": label,
                "before": old_val[:140] if old_val else "(vacío)",
                "after": new_val[:140] if new_val else "(vacío)",
            })

    # Documentos
    if "documents" in new_payload:
        old_docs = {str(d.get("id")): d for d in (old_row.get("documents") or []) if isinstance(d, dict)}
        new_docs = {str(d.get("id")): d for d in (new_payload.get("documents") or []) if isinstance(d, dict)}
        for did, doc in new_docs.items():
            if did not in old_docs:
                required_perms.add("canUploadDocs")
                changes.append({"field": "Documento agregado", "before": "", "after": doc.get("name", did)})
        for did, doc in old_docs.items():
            if did not in new_docs:
                required_perms.add("canDeleteDocsOrNotes")
                changes.append({"field": "Documento eliminado", "before": doc.get("name", did), "after": ""})

    # Notas
    if "notes" in new_payload:
        old_notes = {str(n.get("id")): n for n in (old_row.get("notes") or []) if isinstance(n, dict)}
        new_notes = {str(n.get("id")): n for n in (new_payload.get("notes") or []) if isinstance(n, dict)}
        for nid, note in new_notes.items():
            if nid not in old_notes:
                required_perms.add("canUploadDocs")
                changes.append({"field": "Nota agregada", "before": "", "after": str(note.get("text") or "")[:120]})
        for nid, note in old_notes.items():
            if nid not in new_notes:
                required_perms.add("canDeleteDocsOrNotes")
                changes.append({"field": "Nota eliminada", "before": str(note.get("text") or "")[:120], "after": ""})

    # Plazos / Fechas importantes
    if "important_dates" in new_payload:
        old_dates = {str(d.get("id")): d for d in (old_row.get("important_dates") or []) if isinstance(d, dict)}
        new_dates = {str(d.get("id")): d for d in (new_payload.get("important_dates") or []) if isinstance(d, dict)}
        for did, dt in new_dates.items():
            if did not in old_dates:
                required_perms.add("canManageDates")
                changes.append({"field": "Plazo agregado", "before": "", "after": f"{dt.get('title', '')} ({dt.get('date', '')})"})
            elif old_dates[did].get("status") != dt.get("status"):
                required_perms.add("canManageDates")
                changes.append({
                    "field": f"Plazo '{dt.get('title', '')}'",
                    "before": str(old_dates[did].get("status") or ""),
                    "after": str(dt.get("status") or ""),
                })
        for did, dt in old_dates.items():
            if did not in new_dates:
                required_perms.add("canDeleteDocsOrNotes")
                changes.append({"field": "Plazo eliminado", "before": f"{dt.get('title', '')} ({dt.get('date', '')})", "after": ""})

    return changes, required_perms


def _check_permissions(ctx: dict[str, Any], required_perms: set[str]) -> None:
    perms = ctx["permissions"]
    labels = {
        "canCreateCases": "crear expedientes",
        "canEditCases": "editar información del expediente",
        "canManageDates": "gestionar plazos y fechas",
        "canUploadDocs": "subir documentos o agregar notas",
        "canDeleteDocsOrNotes": "eliminar documentos, notas o plazos",
        "canDeleteCases": "eliminar expedientes",
        "canShareCases": "compartir expedientes",
    }
    for perm in required_perms:
        if not perms.get(perm, False):
            raise HTTPException(
                403,
                f"No tienes permiso en este estudio para {labels.get(perm, perm)}. Solicita autorización al administrador del estudio.",
            )


async def create_case_with_audit(ctx: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    if ctx["isSuspended"]:
        raise HTTPException(403, "Tu cuenta está suspendida.")
    _check_permissions(ctx, {"canCreateCases"})

    firm = ctx.get("rawFirm")
    meta = dict(payload.get("metadata") or {})
    if firm:
        meta["firm_id"] = firm["id"]
        meta["firm_name"] = firm.get("name", "")
    meta["created_by_user_id"] = ctx["userId"]
    meta["created_by_email"] = ctx["email"]
    meta["created_by_name"] = ctx["displayName"]
    meta["created_by_role"] = ctx["roleLabel"]
    meta["last_modified_by_name"] = ctx["displayName"]
    meta["last_modified_by_email"] = ctx["email"]
    meta["last_modified_by_role"] = ctx["roleLabel"]

    db_payload = {
        **payload,
        "user_id": ctx["userId"],
        "metadata": meta,
        "updated_at": _now_iso(),
    }
    if not db_payload.get("id") or str(db_payload["id"]).startswith("temp-") or str(db_payload["id"]).strip() == "":
        db_payload.pop("id", None)

    url, _ = _supabase_cfg()
    headers = _service_headers({
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    })
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(f"{url}/rest/v1/cases", headers=headers, json=db_payload)
    if resp.status_code not in (200, 201):
        raise HTTPException(resp.status_code, f"Error creando expediente en Supabase: {resp.text}")
    rows = resp.json()
    inserted = rows[0] if isinstance(rows, list) and rows else rows

    await append_audit_event(
        ctx,
        action="CREÓ_EXPEDIENTE",
        case_id=inserted.get("id"),
        case_name=inserted.get("client_name"),
        summary=f"Creó el expediente {inserted.get('id')} ({inserted.get('client_name', '')})",
        changes=[{"field": "Expediente", "before": "", "after": f"{inserted.get('id')} - {inserted.get('type', '')}"}],
    )
    return {
        **inserted,
        "_permissions": ctx["permissions"],
        "_isOwner": True,
    }


async def update_case_with_audit(ctx: dict[str, Any], old_case_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    if ctx["isSuspended"]:
        raise HTTPException(403, "Tu cuenta está suspendida.")

    old_row = await _fetch_case_by_id_raw(old_case_id)
    if not old_row:
        raise HTTPException(404, f"Expediente {old_case_id} no encontrado.")

    shared_map = await _fetch_shared_case_ids(ctx["email"])
    if not _can_user_access_case(old_row, ctx, shared_map):
        raise HTTPException(403, "No tienes acceso a este expediente.")

    changes, required_perms = _compute_case_diff(old_row, payload)
    _check_permissions(ctx, required_perms)

    # Preservar el dueño original y metadata del estudio
    old_meta = dict(old_row.get("metadata") or {})
    new_meta = dict(payload.get("metadata") or {})
    merged_meta = {**old_meta, **new_meta}
    if ctx.get("rawFirm") and not merged_meta.get("firm_id"):
        merged_meta["firm_id"] = ctx["rawFirm"]["id"]
    merged_meta["last_modified_by_user_id"] = ctx["userId"]
    merged_meta["last_modified_by_email"] = ctx["email"]
    merged_meta["last_modified_by_name"] = ctx["displayName"]
    merged_meta["last_modified_by_role"] = ctx["roleLabel"]

    # En notas nuevas sin autor real, firmar con el usuario autenticado
    if isinstance(payload.get("notes"), list):
        old_note_ids = {str(n.get("id")) for n in (old_row.get("notes") or []) if isinstance(n, dict)}
        enriched_notes = []
        for n in payload["notes"]:
            if isinstance(n, dict) and str(n.get("id")) not in old_note_ids:
                enriched_notes.append({
                    **n,
                    "author": f"{ctx['displayName']} ({ctx['roleLabel']})",
                    "authorEmail": ctx["email"],
                })
            else:
                enriched_notes.append(n)
        payload["notes"] = enriched_notes

    update_body = {
        **payload,
        "user_id": old_row["user_id"],
        "metadata": merged_meta,
        "updated_at": _now_iso(),
    }

    url, _ = _supabase_cfg()
    headers = _service_headers({
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    })
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.patch(
            f"{url}/rest/v1/cases",
            params={"id": f"eq.{old_case_id}"},
            headers=headers,
            json=update_body,
        )
    if resp.status_code not in (200, 204):
        raise HTTPException(resp.status_code, f"Error actualizando expediente en Supabase: {resp.text}")
    rows = resp.json() if resp.text else []
    updated = rows[0] if isinstance(rows, list) and rows else {**old_row, **update_body}

    if changes:
        action = "EDITÓ_EXPEDIENTE"
        if any("Documento agregado" == c["field"] for c in changes):
            action = "SUBIÓ_DOCUMENTO"
        elif any("Documento eliminado" == c["field"] for c in changes):
            action = "ELIMINÓ_DOCUMENTO"
        elif any("Plazo" in c["field"] for c in changes):
            action = "ACTUALIZÓ_PLAZOS"
        elif any("Nota" in c["field"] for c in changes):
            action = "ACTUALIZÓ_NOTAS"

        summary_parts = [f"{c['field']}: {c['after'] or c['before']}" for c in changes[:3]]
        await append_audit_event(
            ctx,
            action=action,
            case_id=updated.get("id") or old_case_id,
            case_name=updated.get("client_name"),
            summary="; ".join(summary_parts),
            changes=changes,
        )

    return {
        **updated,
        "_permissions": ctx["permissions"],
        "_isOwner": str(old_row.get("user_id") or "") == ctx["userId"] or ctx["role"] == "firm_admin",
    }


async def delete_case_with_audit(ctx: dict[str, Any], case_id: str) -> None:
    if ctx["isSuspended"]:
        raise HTTPException(403, "Tu cuenta está suspendida.")
    old_row = await _fetch_case_by_id_raw(case_id)
    if not old_row:
        raise HTTPException(404, f"Expediente {case_id} no encontrado.")

    shared_map = await _fetch_shared_case_ids(ctx["email"])
    if not _can_user_access_case(old_row, ctx, shared_map):
        raise HTTPException(403, "No tienes acceso a este expediente.")
    _check_permissions(ctx, {"canDeleteCases"})

    url, _ = _supabase_cfg()
    headers = _service_headers()
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.delete(
            f"{url}/rest/v1/cases",
            params={"id": f"eq.{case_id}"},
            headers=headers,
        )
    if resp.status_code not in (200, 204):
        raise HTTPException(resp.status_code, f"Error eliminando expediente: {resp.text}")

    await append_audit_event(
        ctx,
        action="ELIMINÓ_EXPEDIENTE",
        case_id=case_id,
        case_name=old_row.get("client_name"),
        summary=f"Eliminó el expediente {case_id} ({old_row.get('client_name', '')})",
        changes=[{"field": "Expediente eliminado", "before": case_id, "after": ""}],
    )


# =============================================================================
# Gestión del Estudio Jurídico (Miembros, Permisos, Cupos y Chats del Equipo)
# =============================================================================

async def add_or_update_firm_member(
    ctx: dict[str, Any],
    payload: dict[str, Any],
    *,
    target_firm_id: str | None = None,
) -> dict[str, Any]:
    if not ctx["isSuperAdmin"] and ctx["role"] != "firm_admin":
        raise HTTPException(403, "Solo la cuenta principal del estudio puede gestionar abogados o practicantes.")

    firms = await load_firms()
    firm_id = target_firm_id or (ctx.get("rawFirm") or {}).get("id")
    firm = next((f for f in firms if f.get("id") == firm_id), None)
    if not firm:
        raise HTTPException(404, "Estudio jurídico no encontrado.")
    if not ctx["isSuperAdmin"] and str(firm.get("ownerUserId") or "") != ctx["userId"] and (firm.get("ownerEmail") or "").lower() != ctx["email"]:
        raise HTTPException(403, "No administras este estudio jurídico.")

    email = str(payload.get("email") or "").strip().lower()
    if not email or "@" not in email:
        raise HTTPException(400, "Correo electrónico inválido.")
    if email == (firm.get("ownerEmail") or "").strip().lower():
        raise HTTPException(400, "El correo ya corresponde al administrador principal del estudio.")
    if email in SUPER_ADMIN_EMAILS:
        raise HTTPException(400, "No puedes asociar una cuenta Super Admin como miembro subordinado.")

    role = payload.get("role")
    if role not in ("lawyer", "intern"):
        raise HTTPException(400, "El rol del miembro debe ser 'lawyer' (Abogado) o 'intern' (Practicante).")

    members: list[dict[str, Any]] = list(firm.get("members") or [])
    existing_idx = next((i for i, m in enumerate(members) if (m.get("email") or "").lower() == email), -1)

    # Validar que no pertenezca a otro estudio distinto
    for other in firms:
        if other.get("id") == firm.get("id"):
            continue
        if (other.get("ownerEmail") or "").lower() == email or any((m.get("email") or "").lower() == email for m in (other.get("members") or [])):
            raise HTTPException(400, f"El usuario '{email}' ya pertenece a otro estudio ({other.get('name')}).")

    # Validar límite de asientos definido por Super Admin en el Plan del estudio
    if existing_idx < 0:
        plans = await load_plans_list()
        plan_obj = _get_plan_obj(plans, firm.get("planId"))
        seat_limit = _get_firm_seat_limit(firm, plan_obj)
        if seat_limit < 9999 and len(members) >= seat_limit:
            raise HTTPException(
                403,
                f"Límite alcanzado: tu {plan_obj.get('name', 'plan')} permite hasta {seat_limit} abogado(s)/practicante(s). Solicita a LUSTI ampliar tu plan.",
            )

    name = str(payload.get("name") or "").strip()
    password = payload.get("password")
    auth_user, created_auth = await ensure_auth_user(
        email,
        password=password,
        full_name=name,
        company=firm.get("name", ""),
    )

    case_scope = "all" if payload.get("caseScope") == "all" else "selected"
    allowed_case_ids = [str(cid) for cid in (payload.get("allowedCaseIds") or []) if cid]
    permissions = _normalize_permissions(role, payload.get("permissions"))
    active = bool(payload.get("active", True))

    existing_member = members[existing_idx] if existing_idx >= 0 else {}
    member_record = {
        "userId": str(auth_user.get("id")),
        "email": email,
        "name": name or existing_member.get("name") or (auth_user.get("user_metadata") or {}).get("full_name") or email.split("@")[0],
        "role": role,
        "active": active,
        "caseScope": case_scope,
        "allowedCaseIds": allowed_case_ids,
        "permissions": permissions,
        "addedAt": existing_member.get("addedAt") or _now_iso(),
        "updatedAt": _now_iso(),
        "addedBy": existing_member.get("addedBy") or ctx["email"],
    }

    if existing_idx >= 0:
        members[existing_idx] = member_record
    else:
        members.append(member_record)

    firm["members"] = members
    firm["updatedAt"] = _now_iso()
    await save_firms(firms)

    # Registrar plan asignado al estudio en user_plans.json
    user_plans = await load_user_plans_map()
    user_plans[email] = firm.get("planId") or "basico"
    await save_user_plans_map(user_plans)

    await append_audit_event(
        ctx,
        action="ACTUALIZÓ_EQUIPO" if existing_idx >= 0 else "ASOCIÓ_MIEMBRO",
        summary=f"{'Actualizó' if existing_idx >= 0 else 'Asoció'} a {member_record['name']} ({ROLE_LABELS[role]})",
        changes=[{
            "field": "Miembro del estudio",
            "before": existing_member.get("role", ""),
            "after": f"{email} | {ROLE_LABELS[role]} | Acceso: {'Todos' if case_scope == 'all' else f'{len(allowed_case_ids)} expedientes'}",
        }],
        firm_id_override=firm["id"],
    )
    return {"firm": firm, "member": member_record, "createdAccount": created_auth}


async def remove_firm_member(
    ctx: dict[str, Any],
    member_email: str,
    *,
    target_firm_id: str | None = None,
) -> dict[str, Any]:
    if not ctx["isSuperAdmin"] and ctx["role"] != "firm_admin":
        raise HTTPException(403, "Solo el administrador del estudio puede desvincular miembros.")

    firms = await load_firms()
    firm_id = target_firm_id or (ctx.get("rawFirm") or {}).get("id")
    firm = next((f for f in firms if f.get("id") == firm_id), None)
    if not firm:
        raise HTTPException(404, "Estudio jurídico no encontrado.")
    if not ctx["isSuperAdmin"] and (firm.get("ownerEmail") or "").lower() != ctx["email"]:
        raise HTTPException(403, "No administras este estudio.")

    clean_email = member_email.strip().lower()
    old_members = list(firm.get("members") or [])
    removed = next((m for m in old_members if (m.get("email") or "").lower() == clean_email), None)
    if not removed:
        raise HTTPException(404, "Miembro no encontrado en este estudio.")

    firm["members"] = [m for m in old_members if (m.get("email") or "").lower() != clean_email]
    firm["updatedAt"] = _now_iso()
    await save_firms(firms)

    await append_audit_event(
        ctx,
        action="DESVINCULÓ_MIEMBRO",
        summary=f"Desvinculó a {removed.get('name', clean_email)} ({clean_email})",
        changes=[{"field": "Miembro", "before": clean_email, "after": "Desvinculado"}],
        firm_id_override=firm["id"],
    )
    return firm


async def get_firm_team_chats(
    ctx: dict[str, Any],
    *,
    member_email: str | None = None,
    case_id: str | None = None,
    target_firm_id: str | None = None,
) -> dict[str, Any]:
    if not ctx["isSuperAdmin"] and ctx["role"] != "firm_admin":
        raise HTTPException(403, "Solo la cuenta principal del estudio puede auditar conversaciones IA del equipo.")

    firms = await load_firms()
    firm_id = target_firm_id or (ctx.get("rawFirm") or {}).get("id")
    firm = next((f for f in firms if f.get("id") == firm_id), None)
    if not firm:
        raise HTTPException(404, "Estudio no encontrado.")
    if not ctx["isSuperAdmin"] and (firm.get("ownerEmail") or "").lower() != ctx["email"]:
        raise HTTPException(403, "No administras este estudio.")

    # Mapear cada user_id del estudio
    user_info_map: dict[str, dict[str, str]] = {}
    if firm.get("ownerUserId"):
        user_info_map[str(firm["ownerUserId"])] = {
            "userId": str(firm["ownerUserId"]),
            "email": firm.get("ownerEmail", ""),
            "name": firm.get("ownerName") or firm.get("ownerEmail", ""),
            "role": "firm_admin",
            "roleLabel": ROLE_LABELS["firm_admin"],
        }
    for m in firm.get("members") or []:
        if m.get("userId"):
            r_code = m.get("role", "lawyer")
            user_info_map[str(m["userId"])] = {
                "userId": str(m["userId"]),
                "email": m.get("email", ""),
                "name": m.get("name") or m.get("email", ""),
                "role": r_code,
                "roleLabel": ROLE_LABELS.get(r_code, r_code),
            }

    if member_email:
        clean = member_email.strip().lower()
        target_ids = [uid for uid, info in user_info_map.items() if info["email"].lower() == clean]
    else:
        target_ids = list(user_info_map.keys())

    if not target_ids:
        return {"caseChats": [], "globalChats": [], "members": list(user_info_map.values())}

    url, _ = _supabase_cfg()
    headers = _service_headers()
    id_filter = f"in.({','.join(target_ids)})"

    async with httpx.AsyncClient(timeout=20) as client:
        case_params: dict[str, str] = {
            "select": "id,case_id,user_id,role,content,created_at",
            "user_id": id_filter,
            "order": "created_at.desc",
            "limit": "400",
        }
        if case_id:
            case_params["case_id"] = f"eq.{case_id}"

        global_params: dict[str, str] = {
            "select": "id,user_id,assistant_id,role,content,created_at",
            "user_id": id_filter,
            "order": "created_at.desc",
            "limit": "400",
        }

        c_resp, g_resp, cases_resp = await asyncio.gather(
            client.get(f"{url}/rest/v1/case_chats", params=case_params, headers=headers),
            client.get(f"{url}/rest/v1/global_chats", params=global_params, headers=headers),
            client.get(f"{url}/rest/v1/cases", params={"select": "id,client_name,type", "limit": "5000"}, headers=headers),
        )

    case_rows = c_resp.json() if c_resp.status_code == 200 else []
    global_rows = g_resp.json() if g_resp.status_code == 200 else []
    all_cases = cases_resp.json() if cases_resp.status_code == 200 else []
    case_names = {c["id"]: f"{c.get('client_name', '')} ({c.get('type', '')})".strip(" ()") for c in all_cases if isinstance(c, dict) and c.get("id")}

    # Enriquecer nombres de asistentes base y personalizados
    base_agents = await read_storage_json("system/base_agents.json") or []
    agent_names = {a.get("id"): a.get("name", a.get("id")) for a in base_agents if isinstance(a, dict)}

    enriched_case_chats = []
    for row in reversed(case_rows):
        u_info = user_info_map.get(str(row.get("user_id") or ""), {})
        cid = row.get("case_id")
        enriched_case_chats.append({
            **row,
            "caseTitle": case_names.get(cid, cid),
            "actorName": u_info.get("name", ""),
            "actorEmail": u_info.get("email", ""),
            "actorRole": u_info.get("role", ""),
            "actorRoleLabel": u_info.get("roleLabel", ""),
        })

    enriched_global_chats = []
    for row in reversed(global_rows):
        u_info = user_info_map.get(str(row.get("user_id") or ""), {})
        raw_aid = str(row.get("assistant_id") or "general")
        base_aid = raw_aid.split("::")[0]
        session_id = raw_aid.split("::")[1] if "::" in raw_aid else "general"
        enriched_global_chats.append({
            **row,
            "assistantBaseId": base_aid,
            "assistantName": "Asistente General" if base_aid == "general" else agent_names.get(base_aid, base_aid),
            "sessionId": session_id,
            "actorName": u_info.get("name", ""),
            "actorEmail": u_info.get("email", ""),
            "actorRole": u_info.get("role", ""),
            "actorRoleLabel": u_info.get("roleLabel", ""),
        })

    return {
        "caseChats": enriched_case_chats,
        "globalChats": enriched_global_chats,
        "members": list(user_info_map.values()),
    }


# =============================================================================
# Panel Global de Super Admin (Todos los Clientes, Estudios y Cuentas)
# =============================================================================

async def get_super_admin_clients_overview(ctx: dict[str, Any]) -> dict[str, Any]:
    if not ctx["isSuperAdmin"]:
        raise HTTPException(403, "Acceso exclusivo de Super Administrador LUSTI.")

    auth_users, firms, plans, user_plans, all_cases, suspended_map = await asyncio.gather(
        list_auth_users(),
        load_firms(),
        load_plans_list(),
        load_user_plans_map(),
        _fetch_all_cases_raw(),
        load_suspended_emails(),
    )

    cases_by_uid: dict[str, int] = {}
    for c in all_cases:
        uid = str(c.get("user_id") or "")
        if uid:
            cases_by_uid[uid] = cases_by_uid.get(uid, 0) + 1

    # Mapear pertenencia a estudios
    email_to_firm_role: dict[str, dict[str, Any]] = {}
    for f in firms:
        owner_email = (f.get("ownerEmail") or "").strip().lower()
        if owner_email:
            email_to_firm_role[owner_email] = {
                "firmId": f["id"],
                "firmName": f.get("name", ""),
                "role": "firm_admin",
                "roleLabel": ROLE_LABELS["firm_admin"],
                "planId": f.get("planId") or "basico",
                "active": f.get("active", True),
            }
        for m in f.get("members") or []:
            m_email = (m.get("email") or "").strip().lower()
            if m_email:
                r_code = m.get("role", "lawyer")
                email_to_firm_role[m_email] = {
                    "firmId": f["id"],
                    "firmName": f.get("name", ""),
                    "role": r_code,
                    "roleLabel": ROLE_LABELS.get(r_code, r_code),
                    "planId": f.get("planId") or "basico",
                    "active": bool(f.get("active", True) and m.get("active", True)),
                }

    clients = []
    for u in auth_users:
        uid = str(u.get("id") or "")
        email = (u.get("email") or "").strip().lower()
        if not email:
            continue
        meta = u.get("user_metadata") or {}
        firm_rel = email_to_firm_role.get(email)
        is_sa = email in SUPER_ADMIN_EMAILS
        if is_sa:
            role = "super_admin"
            plan_id = "estudio"
        elif firm_rel:
            role = firm_rel["role"]
            plan_id = firm_rel["planId"]
        else:
            role = "independent"
            plan_id = user_plans.get(email) or user_plans.get(uid) or "basico"

        plan_obj = _get_plan_obj(plans, plan_id)
        susp = suspended_map.get(email, {})
        clients.append({
            "userId": uid,
            "email": email,
            "name": meta.get("full_name") or meta.get("name") or email.split("@")[0],
            "company": (firm_rel["firmName"] if firm_rel else meta.get("company")) or "",
            "dni": meta.get("dni") or "",
            "role": role,
            "roleLabel": ROLE_LABELS.get(role, role),
            "firmId": firm_rel["firmId"] if firm_rel else None,
            "firmName": firm_rel["firmName"] if firm_rel else None,
            "planId": plan_id,
            "planName": plan_obj.get("name", plan_id),
            "caseCount": cases_by_uid.get(uid, 0),
            "createdAt": u.get("created_at"),
            "lastSignInAt": u.get("last_sign_in_at"),
            "suspended": bool(susp.get("suspended")),
            "active": (not bool(susp.get("suspended"))) and (firm_rel["active"] if firm_rel else True),
        })

    # Enriquecer cada Estudio con conteo real de casos y límite del plan
    enriched_firms = []
    for f in firms:
        plan_obj = _get_plan_obj(plans, f.get("planId"))
        member_uids = _firm_member_user_ids(f)
        firm_cases = sum(
            1 for c in all_cases
            if (isinstance(c.get("metadata"), dict) and c["metadata"].get("firm_id") == f["id"])
            or str(c.get("user_id") or "") in member_uids
        )
        enriched_firms.append({
            **f,
            "planName": plan_obj.get("name", f.get("planId")),
            "seatLimit": _get_firm_seat_limit(f, plan_obj),
            "seatCount": len(f.get("members") or []),
            "caseCount": firm_cases,
        })

    return {
        "clients": sorted(clients, key=lambda x: x.get("createdAt") or "", reverse=True),
        "firms": enriched_firms,
        "plans": plans,
        "stats": {
            "totalUsers": len(clients),
            "totalFirms": len(enriched_firms),
            "totalCases": len(all_cases),
            "activeUsers": sum(1 for c in clients if c["active"]),
        },
    }


async def upsert_firm_by_super_admin(ctx: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    if not ctx["isSuperAdmin"]:
        raise HTTPException(403, "Solo el Super Administrador LUSTI puede crear o configurar estudios jurídicos.")

    name = str(payload.get("name") or "").strip()
    owner_email = str(payload.get("ownerEmail") or "").strip().lower()
    if not name:
        raise HTTPException(400, "El nombre del estudio jurídico es obligatorio.")
    if not owner_email or "@" not in owner_email:
        raise HTTPException(400, "El correo de la cuenta principal del estudio es obligatorio.")

    plans = await load_plans_list()
    plan_id = payload.get("planId") or "estudio"
    _get_plan_obj(plans, plan_id)

    owner_name = str(payload.get("ownerName") or "").strip()
    owner_password = payload.get("ownerPassword")
    auth_user, created_auth = await ensure_auth_user(
        owner_email,
        password=owner_password,
        full_name=owner_name,
        company=name,
    )
    owner_uid = str(auth_user.get("id"))

    firms = await load_firms()
    firm_id = payload.get("id")
    existing = next((f for f in firms if firm_id and f.get("id") == firm_id), None)

    # Verificar que owner_email no pertenezca ya como admin o miembro a otro estudio
    for f in firms:
        if existing and f.get("id") == existing.get("id"):
            continue
        if (f.get("ownerEmail") or "").lower() == owner_email or any((m.get("email") or "").lower() == owner_email for m in (f.get("members") or [])):
            raise HTTPException(400, f"'{owner_email}' ya está vinculado al estudio '{f.get('name')}'.")

    custom_limit = payload.get("customMaxMembers")
    if custom_limit in ("", None):
        custom_limit = None
    else:
        custom_limit = int(custom_limit)

    if existing:
        existing["name"] = name
        existing["ruc"] = str(payload.get("ruc") or existing.get("ruc") or "").strip()
        existing["ownerEmail"] = owner_email
        existing["ownerUserId"] = owner_uid
        existing["ownerName"] = owner_name or existing.get("ownerName") or (auth_user.get("user_metadata") or {}).get("full_name") or owner_email.split("@")[0]
        existing["planId"] = plan_id
        existing["customMaxMembers"] = custom_limit
        existing["active"] = bool(payload.get("active", existing.get("active", True)))
        existing["updatedAt"] = _now_iso()
        target_firm = existing
    else:
        target_firm = {
            "id": f"firm_{uuid.uuid4().hex[:10]}",
            "name": name,
            "ruc": str(payload.get("ruc") or "").strip(),
            "ownerUserId": owner_uid,
            "ownerEmail": owner_email,
            "ownerName": owner_name or (auth_user.get("user_metadata") or {}).get("full_name") or owner_email.split("@")[0],
            "planId": plan_id,
            "customMaxMembers": custom_limit,
            "active": bool(payload.get("active", True)),
            "members": [],
            "createdAt": _now_iso(),
            "updatedAt": _now_iso(),
            "createdBy": ctx["email"],
        }
        firms.insert(0, target_firm)

    await save_firms(firms)

    # Sincronizar plan al dueño y a todos los miembros del estudio
    user_plans = await load_user_plans_map()
    user_plans[owner_email] = plan_id
    for m in target_firm.get("members") or []:
        if m.get("email"):
            user_plans[m["email"].lower()] = plan_id
    await save_user_plans_map(user_plans)

    return {"firm": target_firm, "createdAccount": created_auth}


async def set_user_suspension(ctx: dict[str, Any], email: str, suspended: bool) -> dict[str, Any]:
    if not ctx["isSuperAdmin"]:
        raise HTTPException(403, "Solo el Super Administrador puede suspender o reactivar cuentas.")
    clean_email = email.strip().lower()
    if clean_email in SUPER_ADMIN_EMAILS:
        raise HTTPException(400, "No puedes suspender una cuenta Super Administrador.")
    susp_map = await load_suspended_emails()
    susp_map[clean_email] = {
        "suspended": bool(suspended),
        "updatedAt": _now_iso(),
        "updatedBy": ctx["email"],
    }
    await save_suspended_emails(susp_map)
    return susp_map[clean_email]


async def get_case_chats_for_user(ctx: dict[str, Any], case_id: str) -> list[dict[str, Any]]:
    row = await _fetch_case_by_id_raw(case_id)
    if not row:
        return []
    shared_map = await _fetch_shared_case_ids(ctx["email"])
    if not _can_user_access_case(row, ctx, shared_map):
        raise HTTPException(403, "No tienes acceso a este expediente.")

    url, _ = _supabase_cfg()
    headers = _service_headers()
    params: dict[str, str] = {
        "select": "id,case_id,user_id,role,content,created_at",
        "case_id": f"eq.{case_id}",
        "order": "created_at.asc",
        "limit": "200",
    }
    # Si no es Super Admin ni Admin del Estudio, solo ve sus propios chats en el caso
    if not ctx["isSuperAdmin"] and ctx["role"] != "firm_admin":
        params["user_id"] = f"eq.{ctx['userId']}"

    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(f"{url}/rest/v1/case_chats", params=params, headers=headers)
    if resp.status_code != 200:
        return []
    rows = resp.json() or []

    # Mapear autor
    user_info_map: dict[str, dict[str, str]] = {}
    firm = ctx.get("rawFirm")
    if firm:
        if firm.get("ownerUserId"):
            user_info_map[str(firm["ownerUserId"])] = {
                "name": firm.get("ownerName") or firm.get("ownerEmail", ""),
                "email": firm.get("ownerEmail", ""),
                "roleLabel": ROLE_LABELS["firm_admin"],
            }
        for m in firm.get("members") or []:
            if m.get("userId"):
                rc = m.get("role", "lawyer")
                user_info_map[str(m["userId"])] = {
                    "name": m.get("name") or m.get("email", ""),
                    "email": m.get("email", ""),
                    "roleLabel": ROLE_LABELS.get(rc, rc),
                }

    out = []
    for r in rows:
        uid = str(r.get("user_id") or "")
        u_info = user_info_map.get(uid) or {}
        out.append({
            **r,
            "actorName": u_info.get("name") or (ctx["displayName"] if uid == ctx["userId"] else ""),
            "actorEmail": u_info.get("email") or (ctx["email"] if uid == ctx["userId"] else ""),
            "actorRoleLabel": u_info.get("roleLabel") or (ctx["roleLabel"] if uid == ctx["userId"] else ""),
        })
    return out

