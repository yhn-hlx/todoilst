from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.security import decrypt_api_key, encrypt_api_key
from app.db.session import get_db
from app.models import User
from app.schemas.user import (
    ApiKeyStatus,
    ApiKeyUpdate,
    BalanceInfo,
    BalanceResponse,
)
from app.services.deepseek import DeepSeekError, fetch_balance

router = APIRouter(prefix="/user", tags=["user"])


def resolve_api_key(user: User) -> str | None:
    return decrypt_api_key(user.api_key_encrypted) or settings.deepseek_api_key or None


@router.put("/api-key", response_model=ApiKeyStatus)
def update_api_key(
    payload: ApiKeyUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ApiKeyStatus:
    current_user.api_key_encrypted = encrypt_api_key(payload.api_key)
    db.commit()
    return ApiKeyStatus(has_api_key=True)


@router.delete("/api-key", response_model=ApiKeyStatus)
def delete_api_key(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ApiKeyStatus:
    current_user.api_key_encrypted = None
    db.commit()
    return ApiKeyStatus(has_api_key=False)


@router.get("/balance", response_model=BalanceResponse)
async def get_balance(current_user: User = Depends(get_current_user)) -> BalanceResponse:
    api_key = resolve_api_key(current_user)
    if not api_key:
        raise HTTPException(status_code=400, detail="未配置 API Key")
    try:
        data = await fetch_balance(api_key)
    except DeepSeekError as exc:
        raise HTTPException(status_code=502, detail=exc.message) from exc
    infos = [
        BalanceInfo(
            currency=info.get("currency", ""),
            total_balance=str(info.get("total_balance", "0")),
            granted_balance=info.get("granted_balance"),
            topped_up_balance=info.get("topped_up_balance"),
        )
        for info in data.get("balance_infos", [])
        if isinstance(info, dict)
    ]
    return BalanceResponse(
        is_available=bool(data.get("is_available", False)),
        balance_infos=infos,
    )
