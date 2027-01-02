from pydantic import BaseModel, ConfigDict
from typing import Optional, List, Literal
from datetime import datetime

class MessageSendRequest(BaseModel):
    receiver_id: Optional[str] = None
    conversation_id: Optional[int] = None
    content: Optional[str] = ""
    media_url: Optional[str] = None
    media_type: Optional[str] = "text"
    reply_to_id: Optional[int] = None

class MessageReactionRequest(BaseModel):
    reaction_type: Literal["like", "love", "haha", "wow", "sad", "angry"]

class MessageReactionItem(BaseModel):
    user_id: str
    user_name: Optional[str] = None
    reaction_type: str

class MessageReactionsResponse(BaseModel):
    message_id: int
    conversation_id: int
    reactions: List[MessageReactionItem] = []

class MessageReplyPreview(BaseModel):
    """Trích dẫn tin gốc. Không kèm media_url vì ảnh/tệp có thể là data URL rất lớn."""
    id: int
    sender_id: str
    sender_name: Optional[str] = None
    content: str
    media_type: Optional[str] = "text"
    is_recalled: bool = False

class CreateGroupRequest(BaseModel):
    name: str
    member_ids: List[str]
    avatar_url: Optional[str] = None

class AddGroupMembersRequest(BaseModel):
    member_ids: List[str]

class UpdateGroupRequest(BaseModel):
    name: Optional[str] = None
    avatar_url: Optional[str] = None

class UpdateMemberRoleRequest(BaseModel):
    role: str  # 'deputy', 'member'

class MessageItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    conversation_id: int
    sender_id: str
    receiver_id: Optional[str] = None
    content: str
    media_url: Optional[str] = None
    media_type: Optional[str] = "text"
    status: str = "sent"  # 'sent', 'delivered', 'read', 'recalled'
    is_read: bool = False
    is_recalled: bool = False
    created_at: datetime
    sender_name: Optional[str] = None
    sender_avatar: Optional[str] = None
    reply_to: Optional[MessageReplyPreview] = None
    reactions: List[MessageReactionItem] = []

class ConversationPartner(BaseModel):
    id: str
    name: str
    username: str
    avatar: Optional[str] = None
    bio: Optional[str] = None
    is_online: bool = False
    is_friend: bool = False
    last_seen: Optional[str] = None
    role: Optional[str] = "member"

class ConversationItem(BaseModel):
    id: int
    user: Optional[ConversationPartner] = None
    status: str = "accepted"  # 'accepted', 'pending', 'blocked'
    type: str = "direct"  # 'direct', 'group'
    name: Optional[str] = None
    avatar: Optional[str] = None
    member_count: int = 2
    members: Optional[List[ConversationPartner]] = None
    initiated_by: Optional[str] = None
    blocked_by: Optional[str] = None
    is_requester: bool = False
    last_message: Optional[str] = None
    last_message_at: Optional[datetime] = None
    unread_count: int = 0
    last_message_status: Optional[str] = None
    last_message_sender_id: Optional[str] = None

class UpdateMessageStatusRequest(BaseModel):
    status: str  # 'delivered', 'read'
