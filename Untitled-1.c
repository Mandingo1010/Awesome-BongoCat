#include <stdio.h>
#include <math.h>

int main ( )
{
    int n; 
    scanf("%d",&n);
    for(int i=0; i<n; i++)
    {
        for(int j=0; j<abs(n-1-2*i); j++)
            printf(" ");
        for(int k=0; k<abs(n-1-abs(n-1-2*i)))
            printf("* ");
        printf("*");
    }
}