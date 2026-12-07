from django.core.exceptions import ImproperlyConfigured
from rest_framework.throttling import ScopedRateThrottle

from .conf import THROTTLE_RATES


class CrmThrottle(ScopedRateThrottle):
    """ScopedRateThrottle with the CRM's default rates (the project may override them)."""

    def get_rate(self):
        try:
            return super().get_rate()
        except ImproperlyConfigured:
            if self.scope in THROTTLE_RATES:
                return THROTTLE_RATES[self.scope]
            raise
