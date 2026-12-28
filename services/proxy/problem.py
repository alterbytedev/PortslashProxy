"""What went wrong, in words for the person who asked."""


class Problem(Exception):
    def __init__(self, message: str, field: str | None = None):
        super().__init__(message)
        self.field = field
